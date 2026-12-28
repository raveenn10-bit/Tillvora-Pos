import base from "../../playwright.config";
export default { ...base, testDir: ".", webServer: { ...(base.webServer as { command: string; url: string }), reuseExistingServer: true, timeout: 90_000, cwd: "../.." } };
