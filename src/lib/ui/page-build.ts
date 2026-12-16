/**
 * The build this page was opened with (owner, 15 December 2026), kept by UpdateNotice
 * so other client parts can compare it with the server's (/api/version) without
 * passing it down: the loading screen uses it to tell a slow page from an old one.
 */

let opened = 'unknown'

export const setPageBuild = (id: string) => { opened = id || 'unknown' }
export const pageBuild = () => opened
