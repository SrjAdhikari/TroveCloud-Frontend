//* e2e/upload-cancel.spec.ts

import { expect, test, type Page, type Route } from "@playwright/test";

const API = "http://localhost:5001/api";
const R2_UPLOAD_URL = "https://r2.e2e.test/files/upload";
const GB = 1_000_000_000;
const FILE_BYTES = 23;

const ok = (route: Route, data: unknown, status = 200) =>
	route.fulfill({
		status,
		contentType: "application/json",
		body: JSON.stringify({ success: true, message: "ok", data }),
	});

// The backend refunds the reserved bytes when the cancel request completes.
const mockBackend = async (page: Page, cancelDelayMs: number) => {
	const state = { reserved: 0, cancelCompleted: false };

	await page.route(`${API}/**`, async (route) => {
		const request = route.request();
		const { pathname } = new URL(request.url());
		const method = request.method();

		if (method === "GET" && pathname === "/api/auth/me") {
			return ok(route, {
				_id: "user-1",
				name: "E2E User",
				email: "e2e@example.test",
				role: "user",
				rootDirId: "root-1",
				profilePicture: null,
				profilePictureUrl: null,
				provider: "email",
				isVerified: true,
				createdAt: "2026-12-01T00:00:00.000Z",
				updatedAt: "2026-12-01T00:00:00.000Z",
			});
		}

		if (method === "GET" && pathname.startsWith("/api/directories")) {
			return ok(route, {
				_id: "root-1",
				name: "root",
				parentDirId: null,
				userId: "user-1",
				breadcrumb: [],
				path: "/",
				files: [],
				childDirectories: [],
			});
		}

		if (method === "GET" && pathname === "/api/storage/usage") {
			return ok(route, {
				used: state.cancelCompleted ? 0 : state.reserved,
				total: GB,
				breakdown: [],
			});
		}

		if (method === "POST" && pathname === "/api/files") {
			state.reserved = FILE_BYTES;
			return ok(
				route,
				{
					fileId: "file-1",
					uploadUrl: R2_UPLOAD_URL,
					contentType: "application/pdf",
					expiresAt: "2026-12-06T00:05:00.000Z",
					uploadExpiresAt: "2026-12-06T00:20:00.000Z",
				},
				201,
			);
		}

		if (method === "POST" && pathname === "/api/files/file-1/cancel") {
			await new Promise((resolve) => setTimeout(resolve, cancelDelayMs));
			state.cancelCompleted = true;
			return ok(route, undefined);
		}

		return route.fulfill({ status: 404, body: `unmocked ${method} ${pathname}` });
	});

	// The transfer never finishes, so the user can cancel it mid-upload.
	await page.route(`${R2_UPLOAD_URL}**`, () => new Promise(() => {}));

	return state;
};

test("storage usage shows the refund once a mid-transfer cancel completes", async ({
	page,
}) => {
	await mockBackend(page, 1000);
	await page.goto("/my-files");

	await page.getByRole("button", { name: "Upload Files" }).first().click();
	await page.getByLabel("Select files to upload").setInputFiles({
		name: "report.pdf",
		mimeType: "application/pdf",
		buffer: Buffer.alloc(FILE_BYTES, "a"),
	});
	await page.getByRole("button", { name: "Upload (1)" }).click();

	const cancelButton = page.getByRole("button", {
		name: "Cancel upload of report.pdf",
	});
	await expect(cancelButton).toBeVisible();

	const cancelResponse = page.waitForResponse(`${API}/files/file-1/cancel`);
	await cancelButton.click();
	await cancelResponse;

	await page.getByRole("button", { name: /E2E User/ }).click();
	await expect(
		page.getByRole("progressbar", { name: "Storage used: 0 B of 1 GB" }),
	).toBeVisible();
});
