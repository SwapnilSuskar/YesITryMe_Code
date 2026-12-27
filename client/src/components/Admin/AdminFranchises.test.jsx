import { fireEvent, render, screen, within } from "@testing-library/react";
import api from "../../config/api";
import AdminFranchises from "./AdminFranchises";
import MyFranchises from "../User/MyFranchises";

jest.mock("react-router-dom", () => ({ Link: ({ children }) => <span>{children}</span> }), { virtual: true });
jest.mock("../../config/api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  API_ENDPOINTS: { franchises: "/api/franchises" },
}));
jest.mock("../../store/useAuthStore", () => ({ useAuthStore: () => "YITM01" }));

const item = { _id: "411001", __v: 1, userId: "YITM01", district: "Pune", state: "Maharashtra",
  status: "active", assignedAt: "2026-01-01T00:00:00Z", owner: { _id: "abc", userId: "YITM01", firstName: "Test", lastName: "Holder", isActive: true } };
const list = { data: { data: [item], total: 1 } };
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("an admin can confirm the holder, assign a PIN and suspend it", async () => {
  api.get.mockResolvedValueOnce({ data: { total: 0, data: [] } })
    .mockResolvedValueOnce({ data: { data: item.owner } }).mockResolvedValue(list);
  api.post.mockResolvedValue({ data: { data: item } });
  api.patch.mockResolvedValue({});
  render(<AdminFranchises />);
  await screen.findByText("No franchises assigned yet");
  fireEvent.click(screen.getByText("Assign franchise"));
  fill("User ID or mobile number", "YITM01");
  fireEvent.click(screen.getByText("Find user"));
  await screen.findByText("Test Holder");
  fill("Indian PIN code", "411001");
  fill("District", "Pune");
  fill("State or union territory", "Maharashtra");
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Assign franchise"));
  await screen.findByText("PIN 411001 assigned to YITM01.");
  expect(api.post).toHaveBeenCalledWith("/api/franchises", { owner: "abc", pin: "411001", district: "Pune", state: "Maharashtra" });
  fireEvent.click(await screen.findByText("Suspend"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Suspend"));
  await screen.findByText("PIN 411001 is now suspended.");
  expect(api.patch).toHaveBeenCalledWith("/api/franchises/411001", { version: 1, status: "suspended" });
});

test("the member page requests only the signed-in holder's territories", async () => {
  api.get.mockResolvedValue(list);
  render(<MyFranchises />);
  await screen.findByText("411001");
  expect(api.get).toHaveBeenLastCalledWith("/api/franchises/mine", expect.any(Object));
  expect(screen.queryByText("Release")).toBeNull();
});

test("edit and transfer send the displayed version and selected holder", async () => {
  api.get.mockResolvedValue(list);
  api.patch.mockResolvedValue({});
  render(<AdminFranchises />);
  fireEvent.click(await screen.findByText("Edit"));
  fill("District", "Mumbai");
  fireEvent.click(screen.getByText("Save changes"));
  await screen.findByText("PIN 411001 location updated.");
  expect(api.patch).toHaveBeenCalledWith("/api/franchises/411001", { district: "Mumbai", state: item.state, version: 1 });
  fireEvent.click(await screen.findByText("Transfer"));
  api.get.mockResolvedValueOnce({ data: { data: { _id: "xyz", userId: "YITM02" } } });
  fill("User ID or mobile number", "YITM02");
  fireEvent.click(screen.getByText("Find user"));
  fireEvent.click(await screen.findByText("Confirm transfer"));
  await screen.findByText("PIN 411001 transferred to YITM02.");
  expect(api.patch).toHaveBeenCalledWith("/api/franchises/411001", { district: item.district, state: item.state, version: 1, owner: "xyz" });
});

test("delete requires confirmation and deleted PINs can be restored", async () => {
  api.get.mockResolvedValue(list);
  api.delete.mockResolvedValue({});
  api.patch.mockResolvedValue({});
  render(<AdminFranchises />);
  fireEvent.click(await screen.findByText("Delete"));
  expect(api.delete).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Delete"));
  await screen.findByText("PIN 411001 is now deleted.");
  expect(api.delete).toHaveBeenCalledWith("/api/franchises/411001", { data: { version: 1 } });
  await screen.findByText("Edit");
  api.get.mockResolvedValueOnce({ data: { total: 1, data: [{ ...item, status: "deleted", __v: 2 }] } });
  fill("Filter status", "deleted");
  fireEvent.click(await screen.findByText("Restore"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Restore"));
  await screen.findByText("PIN 411001 is now released.");
  expect(api.patch).toHaveBeenCalledWith("/api/franchises/411001", { status: "released", version: 2 });
});
