/**
 * Imported first by every program this package ships (the extension, the
 * command-line agent and the SDK), so nothing can be started before the lock.
 * The side effect is the point.
 */
import { lockExecutableLookup } from './executable-lookup';

lockExecutableLookup();
