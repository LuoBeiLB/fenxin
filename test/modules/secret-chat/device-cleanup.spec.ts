import { DataSource } from 'typeorm';
import { AdminMessageService } from 'src/modules/admin/admin-message.service';
import { AccountService } from 'src/modules/account/account.service';
import { AppUser } from 'src/entities/app-user.entity';
import { Device } from 'src/entities/device.entity';

/**
 * V6.2：删除设备的三条管理路径必须同时回收加密会话。
 *
 * 私密会话只对绑定设备可见：设备记录一旦删除，会话在客户端永远不可见，
 * 但只要会话行还在，同一对用户就无法再发起新的加密会话（E2E_PAIR_EXISTS）。
 * 本用例锁定：管理员强制下线、停用账号、注销账号三条路径的回收行为。
 */

const USER = 'user-1';

function deviceRepoMock(devices: any[] = []) {
  return {
    findOne: jest.fn(async ({ where }: any) => devices.find((d) => d.id === where.id) ?? null),
    find: jest.fn(async () => devices.map((d) => ({ id: d.id }))),
    delete: jest.fn(async () => ({ affected: devices.length })),
  };
}

function e2eMock() {
  return { closeSecretChatsBoundTo: jest.fn(async () => 1) };
}

describe('删除设备时回收加密会话（V6.2）', () => {
  it('管理员强制下线：先关会话再删设备', async () => {
    const deviceRepo = deviceRepoMock([{ id: 'dev-1', user_id: USER }]);
    const dataSource: any = { getRepository: (e: any) => (e === Device ? deviceRepo : {}) };
    const events: any = { emitToUsers: jest.fn(), emitToDevices: jest.fn() };
    const audit: any = { log: jest.fn() };
    const e2e = e2eMock();

    const svc = new AdminMessageService(dataSource as DataSource, events, audit, e2e as any);
    await svc.forceOfflineDevice('dev-1', 'admin-1', '127.0.0.1');

    expect(e2e.closeSecretChatsBoundTo).toHaveBeenCalledWith('dev-1', 'device_removed');
    expect(deviceRepo.delete).toHaveBeenCalledWith({ id: 'dev-1' });
    // 顺序：先回收会话，再删设备
    const closeOrder = e2e.closeSecretChatsBoundTo.mock.invocationCallOrder[0];
    const deleteOrder = deviceRepo.delete.mock.invocationCallOrder[0];
    expect(closeOrder).toBeLessThan(deleteOrder);
  });

  it('停用账号：按该用户全部设备逐一回收会话', async () => {
    const userRepo: any = {
      findOne: jest.fn(async () => ({ id: USER, role: 'user', deleted_at: null })),
      update: jest.fn(async () => ({})),
    };
    const deviceRepo = deviceRepoMock([{ id: 'dev-1' }, { id: 'dev-2' }]);
    const dataSource: any = {
      getRepository: (e: any) => (e === AppUser ? userRepo : deviceRepo),
    };
    const e2e = e2eMock();
    const authCache: any = { invalidate: jest.fn() };
    const audit: any = { log: jest.fn() };

    const svc = new AccountService(
      dataSource as DataSource,
      audit,
      authCache,
      { dissolveGroupsOnAccountDelete: jest.fn() } as any,
      e2e as any,
    );
    await svc.toggleAccountStatus(USER, 'disabled', 'admin-1');

    expect(e2e.closeSecretChatsBoundTo).toHaveBeenCalledTimes(2);
    expect(e2e.closeSecretChatsBoundTo).toHaveBeenCalledWith('dev-1', 'device_removed');
    expect(e2e.closeSecretChatsBoundTo).toHaveBeenCalledWith('dev-2', 'device_removed');
    expect(deviceRepo.delete).toHaveBeenCalledWith({ user_id: USER });
  });

  it('启用账号：不回收会话、不删设备', async () => {
    const userRepo: any = {
      findOne: jest.fn(async () => ({ id: USER, role: 'user', deleted_at: null })),
      update: jest.fn(async () => ({})),
    };
    const deviceRepo = deviceRepoMock([]);
    const dataSource: any = {
      getRepository: (e: any) => (e === AppUser ? userRepo : deviceRepo),
    };
    const e2e = e2eMock();

    const svc = new AccountService(
      dataSource as DataSource,
      { log: jest.fn() } as any,
      { invalidate: jest.fn() } as any,
      { dissolveGroupsOnAccountDelete: jest.fn() } as any,
      e2e as any,
    );
    await svc.toggleAccountStatus(USER, 'active', 'admin-1');

    expect(e2e.closeSecretChatsBoundTo).not.toHaveBeenCalled();
    expect(deviceRepo.delete).not.toHaveBeenCalled();
  });

  it('注销账号：先回收会话再删设备', async () => {
    const userRepo: any = {
      findOne: jest.fn(async () => ({
        id: USER,
        role: 'user',
        deleted_at: null,
        phone: '13800000000',
        display_name: '张三',
      })),
      update: jest.fn(async () => ({})),
    };
    const deviceRepo = deviceRepoMock([{ id: 'dev-1' }]);
    const dataSource: any = {
      getRepository: (e: any) => (e === AppUser ? userRepo : deviceRepo),
    };
    const e2e = e2eMock();
    const groupService: any = {
      dissolveGroupsOnAccountDelete: jest.fn(async () => ({ dissolved: 0, total: 0 })),
    };

    const svc = new AccountService(
      dataSource as DataSource,
      { log: jest.fn() } as any,
      { invalidate: jest.fn() } as any,
      groupService,
      e2e as any,
    );
    await svc.softDeleteAccount(USER, 'admin-1');

    expect(e2e.closeSecretChatsBoundTo).toHaveBeenCalledWith('dev-1', 'device_removed');
    const closeOrder = e2e.closeSecretChatsBoundTo.mock.invocationCallOrder[0];
    const deleteOrder = deviceRepo.delete.mock.invocationCallOrder[0];
    expect(closeOrder).toBeLessThan(deleteOrder);
  });
});
