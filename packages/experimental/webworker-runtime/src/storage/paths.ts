/**
 * Virtual root of the worker host's in-memory filesystem. Kept
 * in one module so the process shim, the path/os shims, and the VFS image
 * collector cannot drift apart.
 */

/** Virtual filesystem root; `process.cwd()` and every absolute path start here. */
export const WISH_ROOT = '/dsh'

/** `$WISH_HOME`: durable-state directory inside the image. */
export const WISH_HOME = `${WISH_ROOT}/home`

/** Flat, symlink-free package tree resolved by the worker module loader. */
export const WISH_NODE_MODULES = `${WISH_ROOT}/node_modules`

/** Image configuration directory: the VFS manifest and the shipped agent presets. */
export const WISH_CONFIG = `${WISH_ROOT}/config`

/** Default (empty) workspace directory. */
export const WISH_WORKSPACE = `${WISH_ROOT}/workspace`

/** Temporary directory reported by `os.tmpdir()`. */
export const WISH_TMP = `${WISH_ROOT}/tmp`
