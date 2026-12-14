var StudySync = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // web/cloud-sync.js
  var cloud_sync_exports = {};
  __export(cloud_sync_exports, {
    getUser: () => getUser,
    handleAuthCallback: () => handleAuthCallback,
    login: () => login,
    logout: () => logout,
    readCloud: () => readCloud,
    signup: () => signup,
    writeCloud: () => writeCloud
  });
  var jsonRequest = async (path, options = {}) => {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: { "Content-Type": "application/json", ...options.headers }
    });
    const body = await response.json();
    if (!response.ok) {
      const error = new Error(body.error || "\u8BF7\u6C42\u5931\u8D25");
      error.status = response.status;
      error.revision = body.revision;
      throw error;
    }
    return body;
  };
  async function getUser() {
    try {
      return (await jsonRequest("/api/auth/me")).user;
    } catch (error) {
      if (error.status === 401) return null;
      throw error;
    }
  }
  async function login(email, password) {
    return (await jsonRequest("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) })).user;
  }
  async function signup(email, password) {
    return (await jsonRequest("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password }) })).user;
  }
  async function logout() {
    await jsonRequest("/api/auth/logout", { method: "POST", body: "{}" });
  }
  async function handleAuthCallback() {
    return null;
  }
  async function readCloud() {
    return jsonRequest("/api/sync");
  }
  async function writeCloud(snapshot, revision) {
    const json = JSON.stringify(snapshot);
    const bytes = new TextEncoder().encode(json);
    let payload = { snapshot, revision };
    if (typeof CompressionStream === "function") {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
      const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < compressed.length; offset += 32768) {
        binary += String.fromCharCode(...compressed.subarray(offset, offset + 32768));
      }
      payload = { encoding: "gzip-base64", data: btoa(binary), revision };
    }
    return jsonRequest("/api/sync", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  }
  return __toCommonJS(cloud_sync_exports);
})();
