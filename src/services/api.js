import {
  firebaseAuthApi,
  firebaseTasksApi,
  firebaseAdminApi,
  firebaseTeamsApi,
  firebaseKanbanApi,
  firebaseProjectsApi,
  firebaseCommentsApi,
  firebaseSupportApi,
  firebaseNotesApi,
  SUPPORT_MAX_STEPS,
  SUPPORT_MAX_IMAGES_PER_STEP,
  DEFAULT_KANBAN_COLUMNS,
  normalizeKanbanColumns,
} from './firebaseBackend';

export { DEFAULT_KANBAN_COLUMNS, normalizeKanbanColumns, SUPPORT_MAX_STEPS, SUPPORT_MAX_IMAGES_PER_STEP };

export const authAPI = {
  register: (userData) => firebaseAuthApi.register(userData),
  login: (credentials) => firebaseAuthApi.login(credentials),
  logout: () => firebaseAuthApi.logout(),
  getCurrentUser: () => firebaseAuthApi.me(),
  changePassword: (body) => firebaseAuthApi.changePassword(body),
};

export const tasksAPI = {
  getTasks: (params = {}) => firebaseTasksApi.getTasks(params),
  getTask: (id) => firebaseTasksApi.getTask(id),
  createTask: (taskData) => firebaseTasksApi.createTask(taskData),
  updateTask: (id, taskData) => firebaseTasksApi.updateTask(id, taskData),
  deleteTask: (id) => firebaseTasksApi.deleteTask(id),
  assignTask: (taskId, assignees) => firebaseTasksApi.assignTask(taskId, assignees),
};

export const adminAPI = {
  listUsers: () => firebaseAdminApi.listUsers(),
  createUser: (userData) => firebaseAdminApi.createUser(userData),
  updateUser: (id, userData) => firebaseAdminApi.updateUser(id, userData),
  deleteUser: (id) => firebaseAdminApi.deleteUser(id),
  updateUserRoles: (id, roles) => firebaseAdminApi.updateUserRoles(id, roles),
  updateUserTeams: (id, teams) => firebaseAdminApi.updateUserTeams(id, teams),
  updateUserPermissions: (id, permissions) =>
    firebaseAdminApi.updateUserPermissions(id, permissions),
  getAllTasks: (params) => firebaseAdminApi.getAllTasks(params),
  getTaskStats: () => firebaseAdminApi.getTaskStats(),
  assignTask: (taskId, userId) => firebaseAdminApi.assignTask(taskId, userId),
  updateTask: (taskId, taskData) => firebaseAdminApi.updateTask(taskId, taskData),
};

export const teamsAPI = {
  listTeams: () => firebaseTeamsApi.listTeams(),
  getTeam: (id) => firebaseTeamsApi.getTeam(id),
  createTeam: (teamData) => firebaseTeamsApi.createTeam(teamData),
  updateTeam: (id, teamData) => firebaseTeamsApi.updateTeam(id, teamData),
  deleteTeam: (id) => firebaseTeamsApi.deleteTeam(id),
  getAvailablePermissions: () => firebaseTeamsApi.getAvailablePermissions(),
};

export const kanbanAPI = {
  getKanbanColumns: () => firebaseKanbanApi.getKanbanColumns(),
  saveKanbanColumns: (body) => firebaseKanbanApi.saveKanbanColumns(body),
};

export const projectsAPI = {
  listProjects: () => firebaseProjectsApi.listProjects(),
  createProject: (body) => firebaseProjectsApi.createProject(body),
  updateProject: (id, body) => firebaseProjectsApi.updateProject(id, body),
  deleteProject: (id) => firebaseProjectsApi.deleteProject(id),
};

export const commentsAPI = {
  subscribe: (taskId, onChange, onError) => firebaseCommentsApi.subscribe(taskId, onChange, onError),
  listMentionCandidates: (taskId) => firebaseCommentsApi.listMentionCandidates(taskId),
  addComment: (taskId, body) => firebaseCommentsApi.addComment(taskId, body),
  deleteComment: (taskId, commentId) => firebaseCommentsApi.deleteComment(taskId, commentId),
};

export const supportAPI = {
  listProjects: () => firebaseSupportApi.listProjects(),
  createTicket: (body) => firebaseSupportApi.createTicket(body),
  listMyTickets: () => firebaseSupportApi.listMyTickets(),
};

export const notesAPI = {
  subscribeNotes: (onChange, onError) => firebaseNotesApi.subscribeNotes(onChange, onError),
  createNote: (body) => firebaseNotesApi.createNote(body),
  updateNote: (id, body) => firebaseNotesApi.updateNote(id, body),
  setPinned: (id, pinned) => firebaseNotesApi.setPinned(id, pinned),
  shareNote: (id, shares) => firebaseNotesApi.shareNote(id, shares),
  leaveNote: (id) => firebaseNotesApi.leaveNote(id),
  deleteNote: (id) => firebaseNotesApi.deleteNote(id),
  listTeammates: () => firebaseNotesApi.listTeammates(),
  getUserNames: (ids) => firebaseNotesApi.getUserNames(ids),
};

export async function healthCheck() {
  return { data: { status: 'OK', backend: 'firebase' } };
}
