import { defineConfig } from "@playwright/test";
export default defineConfig({ testDir: "tests/e2e", workers: 1, timeout: 40_000, use: { baseURL: "http://localhost:1420", viewport: { width: 1366, height: 768 }, actionTimeout: 6_000, launchOptions: { executablePath: process.env.CHROME_PATH } }, reporter: [["list"]] });
