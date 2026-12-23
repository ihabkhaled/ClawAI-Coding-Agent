import { EditorReadersHolder } from './editor-readers-holder';

/**
 * One per extension host. The tool is built inside the runtime studio, before
 * the features are registered; the shared holder joins the two.
 */
export const EDITOR_READERS = new EditorReadersHolder();
