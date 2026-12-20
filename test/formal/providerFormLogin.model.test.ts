import { expect, it } from 'vitest';
import { createProviderAccountController } from '@/library/core/account/providerAccountController.service';
import type { LibraryLoginCompletion } from '@/library/core/account/account.contract';
import type { ProviderAccountSummary, ProviderSetupView } from '@/types/onlineMusic';
import { explore, type FormalAction } from './explorer';

// 穷举一次表单提交与改选、关窗、读账号及配置清单的交错。不同登录方式共用同一音源。
const deferred = <T,>() => {
    let resolve: (value: T) => void = () => {};
    const promise = new Promise<T>(done => { resolve = done; });
    return { promise, resolve };
};
const flush = () => new Promise<void>(done => setImmediate(done));
const profile = (providerId: string): ProviderAccountSummary => ({
    providerId, displayName: providerId, shortName: providerId, availability: { configured: true },
    status: 'anonymous', user: null, collections: [],
});
const view: ProviderSetupView = { titleKey: 'test', complete: false, steps: [] };

const setup = async () => {
    const submit = deferred<void>();
    const read = deferred<boolean>();
    const check = deferred<ProviderSetupView | null>();
    const state = {
        active: 'previous',
        pending: 'submit' as 'submit' | 'read' | 'check' | 'settled',
        replaced: false,
        result: null as LibraryLoginCompletion | null,
    };
    const controller = createProviderAccountController({
        auth: {
            resolveLoginMethods: () => Promise.resolve([
                { id: 'paste', preferred: true, labelKey: 'paste', iconKey: '', form: { fields: [{ key: 'token', type: 'password' }] } },
                { id: 'browser', labelKey: 'browser', iconKey: '' },
            ]),
            confirmsLoginInBrowser: () => true,
            checksAfterLogin: () => true,
            checkAfterLogin: () => { state.pending = 'check'; return check.promise; },
            getProviderCapabilities: () => ({ auth: true }),
            getLoginTexts: () => null, getLoginLocalService: () => null, getLoginTtlMs: () => null,
            getLoginDiagnostics: () => Promise.resolve([]), canRunLoginSelfCheck: () => false,
            runLoginSelfCheck: () => Promise.resolve(null), opensLoginPageItself: () => false,
            hasSetup: () => true, getSetup: () => Promise.resolve(view), runSetupAction: () => Promise.resolve(view),
            startLogin: () => { throw new Error('未要求打开浏览器'); },
            checkLogin: () => Promise.resolve({ state: 'waiting' }),
            openLoginPage: () => Promise.resolve(), cancelLogin: () => Promise.resolve(), dropRequestLimits: () => {},
        },
        accounts: {
            listProviders: () => [profile('previous'), profile('selected')],
            getStoredActiveProviderId: () => state.active,
            setActiveProviderId: id => { state.active = id; },
            getProviderLabel: id => id, invalidateActiveRequests: () => {}, subscribe: () => () => {},
        },
        providerAccounts: {
            submitLoginForm: () => submit.promise,
            refresh: () => { state.pending = 'read'; return read.promise; },
            logout: () => Promise.resolve(), confirmLogout: () => Promise.resolve(false),
        },
        switchCleanup: { leaveProvider: () => {}, holdsSongsOf: () => false, dropSongsOf: () => {} },
        clock: { now: () => 0, setTimeout: () => 1, clearTimeout: () => {} },
        diagnostics: { appVersion: null, userAgent: 'test' }, log: () => {},
    });
    await controller.startLogin('selected');
    void controller.submitFormLogin('selected', { token: 'value' }, 'paste').then(result => {
        state.pending = 'settled';
        state.result = result;
    });
    return { controller, state, submit, read, check };
};
type System = Awaited<ReturnType<typeof setup>>;

const observe = ({ controller, state }: System) => {
    const { login, setup: checklist, lastLoginCompletion } = controller.getSnapshot();
    return {
        pending: state.pending, replaced: state.replaced, active: state.active, phase: login?.phase,
        checklist: Boolean(checklist), completed: lastLoginCompletion?.outcome, result: state.result?.outcome,
    };
};

const actions = (system: System): FormalAction<System>[] => {
    const { controller, state, submit, read, check } = system;
    const next: FormalAction<System>[] = [];
    const { phase, checklist } = observe(system);
    if (state.pending === 'submit') next.push({ label: '提交返回', run: () => { submit.resolve(); return flush(); } });
    if (state.pending === 'read') {
        for (const ok of [false, true]) next.push({ label: ok ? '读到账号' : '读取失败', run: () => { read.resolve(ok); return flush(); } });
    }
    if (state.pending === 'check') {
        for (const result of [null, view]) next.push({ label: result ? '有清单' : '无清单', run: () => { check.resolve(result); return flush(); } });
    }
    if (phase && state.pending !== 'settled') {
        next.push({ label: '关窗', run: () => { controller.closeLogin(); state.replaced = true; } });
        if (phase === 'form' || phase === 'ready') next.push({
            label: '切换方式',
            run: async () => { await controller.selectLoginMethod(phase === 'form' ? 'browser' : 'paste'); state.replaced = true; },
        });
    }
    if (checklist) next.push({ label: '清单完成', run: () => controller.finishSetup() });
    return next;
};

it('keeps a replaced method from completing a newer login and leaves setup open until acknowledged', async () => {
    const result = await explore({
        name: 'provider form login', setup, actions, observe, maxDepth: 10,
        teardown: ({ controller }) => controller.dispose(),
        invariants: {
            '换走的表单不切平台、不弹清单、不向窗口报完成': s =>
                s.replaced && (s.active !== 'previous' || s.checklist || s.completed) ? '旧请求影响了新一轮登录' : null,
            '有清单先等确认': s => s.checklist && (s.phase || s.completed) ? '清单与登录或完成通知同时出现' : null,
            '读账号失败保留表单': s => s.completed === 'refresh-failed' && s.phase !== 'form' ? '丢失表单' : null,
            '正常完成后切到登录的平台': s => s.completed === 'completed' && s.active !== 'selected' ? '没有切到目标平台' : null,
        },
        transitions: {
            '过期请求不发起下一步': (before, label, after) =>
                before.replaced && before.pending !== after.pending && after.pending !== 'settled' ? label : null,
            '晚到的回复不动当前界面': (before, label, after) =>
                before.replaced && before.pending !== after.pending && before.phase !== after.phase ? label : null,
            '读到账号后执行平台检查': (before, label, after) =>
                !before.replaced && label === '读到账号' && after.phase !== 'checking' ? '跳过检查' : null,
            '该显示清单时显示': (before, label, after) =>
                !before.replaced && label === '有清单' && !after.checklist ? '跳过清单' : null,
            '清单完成才报完成': (_before, label, after) =>
                label === '清单完成' && after.completed !== 'completed' ? '没报完成' : null,
        },
        eventually: {
            '平台答复后不再等网络': {
                drive: async ({ submit, read, check }) => { submit.resolve(); read.resolve(true); check.resolve(null); await flush(); },
                holds: s => s.pending !== 'settled' || (!s.replaced && !s.checklist && !s.completed) ? '登录未结束' : null,
            },
        },
    });
    expect(result.exhausted).toBe(true);
});
