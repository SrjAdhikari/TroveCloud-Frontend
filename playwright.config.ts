//* playwright.config.ts

import { defineConfig, devices } from "@playwright/test";

// Browser tests mock the backend with page.route, so only the Vite dev server runs.
export default defineConfig({
	testDir: "./e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: [["list"], ["html", { open: "never" }]],
	// Every run keeps proof of what the browser did. Switch to "retain-on-failure" once the suite grows.
	use: {
		baseURL: "http://localhost:5173",
		trace: "on",
		video: "on",
		screenshot: "on",
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
	webServer: {
		command: "npm run dev",
		url: "http://localhost:5173",
		reuseExistingServer: !process.env.CI,
	},
});
