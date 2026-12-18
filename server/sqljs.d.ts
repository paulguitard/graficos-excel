declare module 'sql.js' {
  const initSqlJs: (opts?: { locateFile?: (file: string) => string }) => Promise<unknown>
  export default initSqlJs
}
