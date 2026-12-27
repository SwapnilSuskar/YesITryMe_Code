import { useCallback, useEffect, useState } from "react";
import api, { API_ENDPOINTS } from "../../../config/api";
import { cx, surface } from "../../../design/tokens";
import AdminOverview from "./AdminOverview";
import AdminToolsGrid from "./AdminToolsGrid";
import AdminUsersTable from "./AdminUsersTable";
import UserForm from "./UserFormNew";

/**
 * Admin home (/admin). This file owns the data and the save/delete calls;
 * each section's look and local UI state (search, paging, dialogs) lives in
 * ./dashboard/.
 */
const AdminDashboard = () => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [kycStats, setKycStats] = useState({
    pending: 0,
    approved: 0,
    rejected: 0,
    total: 0
  });
  const [showUserForm, setShowUserForm] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get(API_ENDPOINTS.admin.users);
      setUsers(response.data.users || []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to fetch users");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchKycStats = useCallback(async () => {
    try {
      const response = await api.get(API_ENDPOINTS.kyc.adminStats);
      if (response.data.success) {
        setKycStats(response.data.data);
      }
    } catch (err) {
      console.error("Failed to fetch KYC stats:", err);
    }
  }, []);

  const refreshAll = useCallback(() => {
    fetchUsers();
    fetchKycStats();
  }, [fetchUsers, fetchKycStats]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleEditUser = (user) => {
    setEditingUser(user);
    setShowUserForm(true);
  };

  // The users table asks for confirmation before calling this. Errors are
  // re-thrown so the table's dialog can show them.
  const handleDeleteUser = async (userId) => {
    try {
      await api.delete(`${API_ENDPOINTS.admin.users}/${userId}`);
      fetchUsers();
    } catch (err) {
      console.error("Error deleting user:", err);
      throw new Error(err.response?.data?.message || "Failed to delete user");
    }
  };

  const handleSaveUser = async (userData) => {
    try {
      await api.put(`${API_ENDPOINTS.admin.users}/${editingUser._id}`, userData);
      setShowUserForm(false);
      fetchUsers();
    } catch (err) {
      console.error("Error saving user:", err);
      throw err;
    }
  };

  return (
    <div className={cx(surface.page, "pt-20 pb-16")}>
      <div className={cx(surface.shell, "space-y-6 sm:space-y-8")}>
        <AdminOverview
          users={users}
          kycStats={kycStats}
          loading={loading}
          onRefresh={refreshAll}
        />

        <AdminToolsGrid kycPending={kycStats.pending} />

        <AdminUsersTable
          users={users}
          loading={loading}
          error={error}
          onRetry={fetchUsers}
          onEdit={handleEditUser}
          onDelete={handleDeleteUser}
        />
      </div>

      {editingUser && showUserForm && (
        <UserForm
          user={editingUser}
          mode="edit"
          onSave={handleSaveUser}
          onCancel={() => setShowUserForm(false)}
        />
      )}
    </div>
  );
};

export default AdminDashboard;
