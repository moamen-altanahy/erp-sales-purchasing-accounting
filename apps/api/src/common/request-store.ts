import { AsyncLocalStorage } from 'async_hooks';

/** The current request's id and address, so any service can put them on an audit row. */
export const requestStore = new AsyncLocalStorage<{ requestId?: string; ip?: string }>();
