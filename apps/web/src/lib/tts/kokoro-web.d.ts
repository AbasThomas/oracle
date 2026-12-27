// kokoro-js's self-contained browser bundle is served from /vendor/ and
// imported natively (webpackIgnore) so webpack never touches ORT's dynamic
// imports. Re-export its types for the worker.
declare module "*kokoro.web.js" {
  export * from "kokoro-js";
}
