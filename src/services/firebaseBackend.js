import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  addDoc,
  writeBatch,
  increment,
  serverTimestamp,
  getCountFromServer,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updatePassword,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import { getDb, getFirebaseAuth, getFirebaseWebApiKey } from '../firebase/app';
import { normalizeNoteTitle, validateNoteContent } from '../utils/notes';

/** @type {string[]} */
export const AVAILABLE_PERMISSIONS = [
  'tasks.create',
  'tasks.update',
  'tasks.delete',
  'tasks.assign',
  'projects.manage',
  'kanban.manage',
  'admin.access',
];

/** Default Kanban columns (ids are stored on tasks as `status`). */
export const DEFAULT_KANBAN_COLUMNS = [
  { id: 'pending', label: 'Pending', color: '#f59e0b', order: 0, isDone: false },
  { id: 'in-progress', label: 'In Progress', color: '#3b82f6', order: 1, isDone: false },
  { id: 'completed', label: 'Completed', color: '#10b981', order: 2, isDone: true },
];

function apiError(message, status = 400) {
  const err = new Error(message);
  err.response = { data: { message }, status };
  return err;
}

function mapAuthMessage(code, fallback) {
  const map = {
    'auth/email-already-in-use': 'User with this email already exists',
    'auth/invalid-email': 'Invalid email',
    'auth/invalid-credential': 'Invalid email or password',
    'auth/wrong-password': 'Invalid email or password',
    'auth/user-not-found': 'Invalid email or password',
    'auth/weak-password': 'Password must be at least 6 characters',
    'auth/too-many-requests': 'Too many attempts. Try again later.',
  };
  return map[code] || fallback || 'Authentication failed';
}

function tsToIso(v) {
  if (!v) return v;
  if (typeof v.toDate === 'function') return v.toDate().toISOString();
  if (v instanceof Date) return v.toISOString();
  return v;
}

/**
 * A client account can only file support tickets, so the role is exclusive:
 * mixing it with staff roles would grant workspace access.
 */
function normalizeRoles(roles) {
  const list = Array.isArray(roles) && roles.length ? roles : ['member'];
  return list.includes('client') ? ['client'] : list;
}

function computePermissions(profile, teamsById) {
  const roles = profile.roles || [];
  if (roles.includes('client')) return [];
  if (roles.includes('admin')) {
    return [...AVAILABLE_PERMISSIONS];
  }
  const set = new Set();
  (profile.teamIds || []).forEach((tid) => {
    const t = teamsById[tid];
    (t?.permissions || []).forEach((p) => set.add(p));
  });
  (profile.directPermissions || []).forEach((p) => set.add(p));
  return Array.from(set);
}

async function loadTeamsById() {
  const db = getDb();
  const snap = await getDocs(collection(db, 'teams'));
  /** @type {Record<string, object>} */
  const teamsById = {};
  snap.forEach((d) => {
    teamsById[d.id] = { _id: d.id, ...d.data() };
  });
  return teamsById;
}

function fullName(firstName, lastName, email) {
  const n = `${firstName || ''} ${lastName || ''}`.trim();
  return n || email || '';
}

async function getUserMini(uid, cache) {
  if (cache[uid]) return cache[uid];
  const db = getDb();
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) {
    cache[uid] = { _id: uid, id: uid, email: '', firstName: '', lastName: '' };
    return cache[uid];
  }
  const d = snap.data();
  cache[uid] = {
    _id: uid,
    id: uid,
    email: d.email || '',
    firstName: d.firstName || '',
    lastName: d.lastName || '',
    fullName: fullName(d.firstName, d.lastName, d.email),
  };
  return cache[uid];
}

function userDocToAppUser(data, uid, teamsById) {
  const teamsPopulated = (data.teamIds || [])
    .map((id) => teamsById[id])
    .filter(Boolean);
  const permissions = computePermissions(data, teamsById);
  return {
    id: uid,
    _id: uid,
    email: data.email || '',
    firstName: data.firstName || '',
    lastName: data.lastName || '',
    fullName: fullName(data.firstName, data.lastName, data.email),
    roles: data.roles || ['member'],
    teams: teamsPopulated,
    permissions,
    lastLogin: tsToIso(data.lastLogin),
    mustChangePassword: !!data.mustChangePassword,
    supportProjectId: data.supportProjectId || '',
  };
}

async function loadAppUserForAuth(firebaseUser) {
  const db = getDb();
  const uref = doc(db, 'users', firebaseUser.uid);
  let usnap = await getDoc(uref);
  if (!usnap.exists()) {
    await setDoc(uref, {
      email: firebaseUser.email || '',
      firstName: '',
      lastName: '',
      roles: ['member'],
      teamIds: [],
      createdAt: serverTimestamp(),
    });
    usnap = await getDoc(uref);
  }
  const pdata = usnap.data();
  if (pdata.disabled) {
    await signOut(getFirebaseAuth());
    throw apiError('This account has been disabled.', 403);
  }
  const teamsById = await loadTeamsById();
  await updateDoc(uref, { lastLogin: serverTimestamp() }).catch(() => {});
  return userDocToAppUser(pdata, firebaseUser.uid, teamsById);
}

async function requireAuth() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw apiError('Unauthorized', 401);
  return u;
}

async function requireAdmin() {
  const u = await requireAuth();
  const db = getDb();
  const snap = await getDoc(doc(db, 'users', u.uid));
  const roles = snap.data()?.roles || [];
  if (!roles.includes('admin')) throw apiError('Forbidden', 403);
  return u;
}

/** Support tickets are for client accounts; admins may use the page too. */
async function requireSupportAccess() {
  const u = await requireAuth();
  const snap = await getDoc(doc(getDb(), 'users', u.uid));
  const roles = snap.data()?.roles || [];
  if (!roles.includes('client') && !roles.includes('admin')) throw apiError('Forbidden', 403);
  return u;
}

async function requireKanbanManage() {
  const u = await requireAuth();
  const db = getDb();
  const snap = await getDoc(doc(db, 'users', u.uid));
  const data = snap.data() || {};
  if ((data.roles || []).includes('admin')) return u;
  const teamsById = await loadTeamsById();
  const perms = computePermissions(data, teamsById);
  if (perms.includes('kanban.manage')) return u;
  throw apiError('Forbidden', 403);
}

async function requireProjectsManage() {
  const u = await requireAuth();
  const db = getDb();
  const snap = await getDoc(doc(db, 'users', u.uid));
  const data = snap.data() || {};
  if ((data.roles || []).includes('admin')) return u;
  const teamsById = await loadTeamsById();
  const perms = computePermissions(data, teamsById);
  if (perms.includes('projects.manage')) return u;
  throw apiError('Forbidden', 403);
}

function slugifyKanbanId(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '');
  return s || '';
}

export function normalizeKanbanColumns(input) {
  const arr = Array.isArray(input) ? input : [];
  const sorted = [...arr].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const seen = new Set();
  const out = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const c = sorted[i];
    let id = slugifyKanbanId(c.id);
    if (!id) id = slugifyKanbanId(c.label) || `col-${out.length}`;
    let n = 0;
    let uid = id;
    while (seen.has(uid)) {
      n += 1;
      uid = `${id}-${n}`;
    }
    seen.add(uid);
    const label = String(c.label || uid).trim().slice(0, 80) || uid;
    const color = /^#[0-9A-Fa-f]{6}$/.test(String(c.color || '').trim())
      ? String(c.color).trim()
      : '#64748b';
    out.push({
      id: uid,
      label,
      color,
      order: out.length,
      isDone: !!c.isDone,
    });
  }
  if (out.length === 0) return DEFAULT_KANBAN_COLUMNS.map((x, i) => ({ ...x, order: i }));
  const doneIdx = out.findIndex((c) => c.isDone);
  const markIdx = doneIdx === -1 ? out.length - 1 : doneIdx;
  out.forEach((c, i) => {
    c.isDone = i === markIdx;
  });
  return out;
}

async function loadKanbanColumnsNormalized() {
  const db = getDb();
  const snap = await getDoc(doc(db, 'appConfig', 'kanban'));
  if (!snap.exists()) return normalizeKanbanColumns(DEFAULT_KANBAN_COLUMNS);
  return normalizeKanbanColumns(snap.data().columns);
}

function assertValidTaskStatus(status, columns) {
  const ids = columns.map((c) => c.id);
  if (!ids.includes(status)) {
    throw apiError(`Invalid task status. Use one of: ${ids.join(', ')}`, 400);
  }
}

async function hydrateTaskDoc(taskId, data) {
  const cache = {};
  const assigneeIds = data.assigneeIds || [];
  const assignees = await Promise.all(
    assigneeIds.map((id) => getUserMini(id, cache))
  );
  const userMini = data.userId ? await getUserMini(data.userId, cache) : null;
  return {
    _id: taskId,
    id: taskId,
    title: data.title,
    description: data.description || '',
    status: data.status || 'pending',
    priority: data.priority || 'medium',
    dueDate: tsToIso(data.dueDate),
    projectId: data.projectId || '',
    isArchived: !!data.isArchived,
    commentCount: data.commentCount || 0,
    user: userMini,
    assignees,
    history: (data.history || []).map((h) => ({
      ...h,
      timestamp: tsToIso(h.timestamp) || h.timestamp,
    })),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

async function fetchUserTasksMerged(uid) {
  const db = getDb();
  const col = collection(db, 'tasks');
  const q1 = query(
    col,
    where('assigneeIds', 'array-contains', uid),
    where('isArchived', '==', false)
  );
  const q2 = query(col, where('userId', '==', uid), where('isArchived', '==', false));
  const [s1, s2] = await Promise.all([getDocs(q1), getDocs(q2)]);
  const byId = {};
  s1.forEach((d) => {
    byId[d.id] = d;
  });
  s2.forEach((d) => {
    byId[d.id] = d;
  });
  return Object.values(byId);
}

async function fetchUserProjectsMerged(uid) {
  const db = getDb();
  const col = collection(db, 'projects');
  const q1 = query(col, where('ownerId', '==', uid));
  const q2 = query(col, where('memberIds', 'array-contains', uid));
  const [s1, s2] = await Promise.all([getDocs(q1), getDocs(q2)]);
  const byId = {};
  s1.forEach((d) => {
    byId[d.id] = d;
  });
  s2.forEach((d) => {
    byId[d.id] = d;
  });
  return Object.values(byId);
}

function projectDocToProject(id, data) {
  return {
    _id: id,
    id,
    name: data.name || 'Untitled Project',
    description: data.description || '',
    color: data.color || '#3b82f6',
    ownerId: data.ownerId || '',
    memberIds: data.memberIds || [],
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

async function ensureProjectAccess(projectId, uid) {
  const db = getDb();
  const psnap = await getDoc(doc(db, 'projects', projectId));
  if (!psnap.exists()) throw apiError('Project not found', 404);
  const pdata = psnap.data();
  const hasAccess = pdata.ownerId === uid || (pdata.memberIds || []).includes(uid);
  if (!hasAccess) throw apiError('Forbidden', 403);
  return { id: psnap.id, data: pdata };
}

export const firebaseAuthApi = {
  async login({ email, password, rememberMe = true }) {
    try {
      const auth = getFirebaseAuth();
      // Remember me keeps the session across restarts; otherwise it ends when the window closes.
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const token = await cred.user.getIdToken();
      const user = await loadAppUserForAuth(cred.user);
      return { data: { token, user } };
    } catch (e) {
      if (e.response?.data?.message) throw e;
      throw apiError(mapAuthMessage(e.code, e.message), 401);
    }
  },

  async register(body) {
    const { email, password, firstName, lastName } = body;
    try {
      const db = getDb();
      const count = await getCountFromServer(collection(db, 'users'));
      const isFirst = count.data().count === 0;
      const auth = getFirebaseAuth();
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const token = await cred.user.getIdToken();
      await setDoc(doc(db, 'users', cred.user.uid), {
        email: email.toLowerCase(),
        firstName: firstName || '',
        lastName: lastName || '',
        roles: isFirst ? ['admin'] : ['member'],
        teamIds: [],
        createdAt: serverTimestamp(),
        lastLogin: serverTimestamp(),
      });
      const teamsById = await loadTeamsById();
      const usnap = await getDoc(doc(db, 'users', cred.user.uid));
      const user = userDocToAppUser(usnap.data(), cred.user.uid, teamsById);
      return { data: { token, user } };
    } catch (e) {
      if (e.response?.data?.message) throw e;
      throw apiError(mapAuthMessage(e.code, e.message), 400);
    }
  },

  async logout() {
    await signOut(getFirebaseAuth());
    return { data: { message: 'Logged out' } };
  },

  async me() {
    const u = await requireAuth();
    const user = await loadAppUserForAuth(u);
    return { data: { user } };
  },

  async changePassword({ newPassword }) {
    const u = await requireAuth();
    if (!newPassword || newPassword.length < 6) {
      throw apiError('Password must be at least 6 characters', 400);
    }
    const db = getDb();
    const ref = doc(db, 'users', u.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw apiError('User not found', 404);
    if (!snap.data()?.mustChangePassword) {
      throw apiError('Password change is not required for this account', 400);
    }
    try {
      await updatePassword(u, newPassword);
    } catch (e) {
      throw apiError(mapAuthMessage(e.code, e.message), 400);
    }
    await updateDoc(ref, {
      mustChangePassword: false,
      passwordChangedAt: serverTimestamp(),
    });
    const user = await loadAppUserForAuth(u);
    return { data: { user } };
  },
};

async function authRestSignUp(email, password) {
  const key = getFirebaseWebApiKey();
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${key}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    const raw = data.error?.message || '';
    const code = raw.includes('EMAIL_EXISTS')
      ? 'auth/email-already-in-use'
      : raw.includes('WEAK_PASSWORD')
        ? 'auth/weak-password'
        : '';
    throw apiError(mapAuthMessage(code, raw) || raw || 'Could not create user', 400);
  }
  return data.localId;
}

export const firebaseTasksApi = {
  async getTasks(params = {}) {
      const u = await requireAuth();
      const page = Math.max(1, parseInt(params.page, 10) || 1);
      const pageSize = Math.min(100, parseInt(params.limit, 10) || 10);
      const sortBy = params.sortBy || 'createdAt';
      const sortOrder = params.sortOrder === 'asc' ? 1 : -1;
      const docs = await fetchUserTasksMerged(u.uid);
      let list = await Promise.all(docs.map((d) => hydrateTaskDoc(d.id, d.data())));
      if (params.status) list = list.filter((t) => t.status === params.status);
      if (params.priority) list = list.filter((t) => t.priority === params.priority);
      list.sort((a, b) => {
        const av = a[sortBy];
        const bv = b[sortBy];
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        if (av < bv) return sortOrder * -1;
        if (av > bv) return sortOrder * 1;
        return 0;
      });
      const total = list.length;
      const pages = Math.max(1, Math.ceil(total / pageSize));
      const slice = list.slice((page - 1) * pageSize, page * pageSize);
      return {
        data: {
          tasks: slice,
          pagination: { current: page, pages, total },
        },
      };
    },

  async getTask(id) {
      const u = await requireAuth();
      const db = getDb();
      const tref = doc(db, 'tasks', id);
      const snap = await getDoc(tref);
      if (!snap.exists()) throw apiError('Task not found', 404);
      const d = snap.data();
      const ok =
        d.userId === u.uid || (d.assigneeIds || []).includes(u.uid);
      if (!ok) throw apiError('Forbidden', 403);
      return { data: await hydrateTaskDoc(id, d) };
    },

  async createTask(body) {
      const u = await requireAuth();
      const db = getDb();
      if (!body.projectId) throw apiError('Project is required to create a task', 400);
      await ensureProjectAccess(body.projectId, u.uid);
      const columns = await loadKanbanColumnsNormalized();
      const firstId = columns[0]?.id || 'pending';
      const status =
        body.status != null && body.status !== '' ? body.status : firstId;
      assertValidTaskStatus(status, columns);
      const assignees = [...(body.assignees || [])];
      if (!assignees.includes(u.uid)) assignees.push(u.uid);
      const tref = doc(collection(db, 'tasks'));
      const payload = {
        title: body.title,
        description: body.description || '',
        status,
        priority: body.priority || 'medium',
        dueDate: body.dueDate || null,
        projectId: body.projectId,
        userId: u.uid,
        assigneeIds: assignees,
        isArchived: false,
        history: [
          {
            action: 'created',
            actor: u.uid,
            changes: body,
            timestamp: new Date().toISOString(),
          },
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(tref, payload);
      const snap = await getDoc(tref);
      return { data: await hydrateTaskDoc(tref.id, snap.data()) };
    },

  async updateTask(id, body) {
      const u = await requireAuth();
      const db = getDb();
      const tref = doc(db, 'tasks', id);
      const snap = await getDoc(tref);
      if (!snap.exists()) throw apiError('Task not found', 404);
      const existing = snap.data();
      const ok =
        existing.userId === u.uid || (existing.assigneeIds || []).includes(u.uid);
      if (!ok) throw apiError('Forbidden', 403);
      const fields = {};
      if (body.status !== undefined) {
        const columns = await loadKanbanColumnsNormalized();
        assertValidTaskStatus(body.status, columns);
      }
      ['title', 'description', 'status', 'priority', 'dueDate'].forEach((k) => {
        if (body[k] !== undefined) fields[k] = body[k];
      });
      if (body.assignees) {
        fields.assigneeIds = body.assignees;
      }
      const historyEntry = {
        action: 'updated',
        actor: u.uid,
        changes: body,
        timestamp: new Date().toISOString(),
      };
      await updateDoc(tref, {
        ...fields,
        updatedAt: serverTimestamp(),
        history: [...(existing.history || []), historyEntry],
      });
      const next = await getDoc(tref);
      return { data: await hydrateTaskDoc(id, next.data()) };
    },

  async deleteTask(id) {
      const u = await requireAuth();
      const db = getDb();
      const tref = doc(db, 'tasks', id);
      const snap = await getDoc(tref);
      if (!snap.exists()) throw apiError('Task not found', 404);
      const existing = snap.data();
      const ok =
        existing.userId === u.uid || (existing.assigneeIds || []).includes(u.uid);
      if (!ok) throw apiError('Forbidden', 403);
      await updateDoc(tref, {
        isArchived: true,
        updatedAt: serverTimestamp(),
        history: [
          ...(existing.history || []),
          { action: 'archived', actor: u.uid, timestamp: new Date().toISOString() },
        ],
      });
      return { data: { message: 'Task archived' } };
    },

  async assignTask(taskId, assignees) {
      const u = await requireAuth();
      const db = getDb();
      const tref = doc(db, 'tasks', taskId);
      const snap = await getDoc(tref);
      if (!snap.exists()) throw apiError('Task not found', 404);
      const existing = snap.data();
      const isAssigned = (existing.assigneeIds || []).includes(u.uid);
      const isOwner = existing.userId === u.uid;
      const userSnap = await getDoc(doc(db, 'users', u.uid));
      const isAdminUser = (userSnap.data()?.roles || []).includes('admin');
      if (!isAdminUser && !isAssigned && !isOwner) {
        throw apiError('Forbidden', 403);
      }
      const assigneeIds = assignees || [];
      await updateDoc(tref, {
        assigneeIds,
        updatedAt: serverTimestamp(),
        history: [
          ...(existing.history || []),
          {
            action: 'assignees_updated',
            actor: u.uid,
            changes: { assigneeIds },
            timestamp: new Date().toISOString(),
          },
        ],
      });
      const next = await getDoc(tref);
      const task = await hydrateTaskDoc(taskId, next.data());
      return { data: { task, message: 'Updated' } };
    },
};

export const firebaseKanbanApi = {
  async getKanbanColumns() {
    await requireAuth();
    const columns = await loadKanbanColumnsNormalized();
    return { data: { columns } };
  },

  async saveKanbanColumns(body) {
    await requireKanbanManage();
    const columns = normalizeKanbanColumns(body.columns);
    const db = getDb();
    await setDoc(doc(db, 'appConfig', 'kanban'), {
      columns,
      updatedAt: serverTimestamp(),
    });
    return { data: { columns } };
  },
};

export const firebaseProjectsApi = {
  async listProjects() {
      const u = await requireAuth();
      const docs = await fetchUserProjectsMerged(u.uid);
      const projects = docs
        .map((d) => projectDocToProject(d.id, d.data()))
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      return { data: { projects } };
    },

  async createProject(body) {
      const u = await requireProjectsManage();
      const name = String(body?.name || '').trim();
      if (!name) throw apiError('Project name is required', 400);
      const db = getDb();
      const pref = doc(collection(db, 'projects'));
      const payload = {
        name: name.slice(0, 80),
        description: String(body?.description || '').trim(),
        color: /^#[0-9A-Fa-f]{6}$/.test(String(body?.color || '').trim())
          ? String(body.color).trim()
          : '#3b82f6',
        ownerId: u.uid,
        memberIds: [u.uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(pref, payload);
      const snap = await getDoc(pref);
      return { data: { project: projectDocToProject(pref.id, snap.data()) } };
    },

  async updateProject(id, body) {
      const u = await requireProjectsManage();
      const db = getDb();
      const pref = doc(db, 'projects', id);
      const snap = await getDoc(pref);
      if (!snap.exists()) throw apiError('Project not found', 404);
      const existing = snap.data();
      const name = String(body?.name || '').trim();
      if (!name) throw apiError('Project name is required', 400);
      const patch = {
        name: name.slice(0, 80),
        description: String(body?.description || '').trim(),
        updatedAt: serverTimestamp(),
      };
      if (body?.color !== undefined) {
        patch.color = /^#[0-9A-Fa-f]{6}$/.test(String(body.color || '').trim())
          ? String(body.color).trim()
          : existing.color || '#3b82f6';
      }
      await updateDoc(pref, patch);
      const next = await getDoc(pref);
      return { data: { project: projectDocToProject(id, next.data()) } };
    },

  async deleteProject(id) {
      const u = await requireProjectsManage();
      const db = getDb();
      const pref = doc(db, 'projects', id);
      const snap = await getDoc(pref);
      if (!snap.exists()) throw apiError('Project not found', 404);
      const existing = snap.data();
      const taskSnap = await getDocs(
        query(collection(db, 'tasks'), where('projectId', '==', id), where('isArchived', '==', false))
      );
      if (!taskSnap.empty) {
        throw apiError('Please archive or move project tasks before deleting this project', 400);
      }

      await deleteDoc(pref);
      return { data: { message: 'Project deleted' } };
    },
};

const COMMENT_MAX_LENGTH = 5000;
const COMMENT_MAX_IMAGES = 3;
// Firestore documents cap at 1 MiB; keep a margin for the other fields.
const COMMENT_MAX_PAYLOAD = 900_000;

function displayNameOf(profile) {
  const name = `${profile?.firstName || ''} ${profile?.lastName || ''}`.trim();
  return name || profile?.email || 'Unknown';
}

/** Who may read and write a task's comments: its owner, its assignees and admins. */
async function requireTaskAccess(taskId) {
  const u = await requireAuth();
  const db = getDb();
  const tsnap = await getDoc(doc(db, 'tasks', taskId));
  if (!tsnap.exists()) throw apiError('Task not found', 404);
  const task = tsnap.data();
  const isParticipant = task.userId === u.uid || (task.assigneeIds || []).includes(u.uid);
  const usnap = await getDoc(doc(db, 'users', u.uid));
  const profile = usnap.data() || {};
  const isAdmin = (profile.roles || []).includes('admin');
  if (!isParticipant && !isAdmin) throw apiError('Forbidden', 403);
  return { u, task, profile, isAdmin };
}

function commentDocToComment(id, data) {
  return {
    id,
    authorId: data.authorId,
    authorName: data.authorName || 'Unknown',
    body: data.body || '',
    mentionIds: data.mentionIds || [],
    images: data.images || [],
    // Pending server timestamps are null locally; show them as "just now".
    createdAt: tsToIso(data.createdAt) || new Date().toISOString(),
  };
}

export const firebaseCommentsApi = {
  /** Live comment thread, oldest first. Returns an unsubscribe function. */
  subscribe(taskId, onChange, onError) {
    const db = getDb();
    const q = query(collection(db, 'tasks', taskId, 'comments'), orderBy('createdAt', 'asc'));
    return onSnapshot(
      q,
      (snap) => onChange(snap.docs.map((d) => commentDocToComment(d.id, d.data({ serverTimestamps: 'estimate' })))),
      onError
    );
  },

  /** People who can see the task, i.e. who a mention can actually reach. */
  async listMentionCandidates(taskId) {
    const { task } = await requireTaskAccess(taskId);
    const ids = [...new Set([task.userId, ...(task.assigneeIds || [])].filter(Boolean))];
    const cache = {};
    const users = await Promise.all(ids.map((id) => getUserMini(id, cache)));
    return { data: { users: users.map((x) => ({ ...x, name: displayNameOf(x) })) } };
  },

  async addComment(taskId, body) {
    const { u, task, profile } = await requireTaskAccess(taskId);
    const text = String(body?.body || '').trim();
    const images = (Array.isArray(body?.images) ? body.images : [])
      .filter((x) => typeof x === 'string' && x.startsWith('data:image/'))
      .slice(0, COMMENT_MAX_IMAGES);
    if (!text && images.length === 0) throw apiError('Write a comment or attach an image', 400);
    if (text.length > COMMENT_MAX_LENGTH) {
      throw apiError(`Comments are limited to ${COMMENT_MAX_LENGTH} characters`, 400);
    }
    if (text.length + images.reduce((n, x) => n + x.length, 0) > COMMENT_MAX_PAYLOAD) {
      throw apiError('Attached images are too large. Remove one or use smaller photos.', 400);
    }
    const allowed = new Set([task.userId, ...(task.assigneeIds || [])]);
    const mentionIds = [...new Set(body?.mentionIds || [])].filter((id) => allowed.has(id) && id !== u.uid);

    const db = getDb();
    const ref = await addDoc(collection(db, 'tasks', taskId, 'comments'), {
      authorId: u.uid,
      authorName: displayNameOf(profile),
      body: text,
      mentionIds,
      images,
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'tasks', taskId), { commentCount: increment(1) });
    return { data: { id: ref.id } };
  },

  async deleteComment(taskId, commentId) {
    const { u, isAdmin } = await requireTaskAccess(taskId);
    const db = getDb();
    const cref = doc(db, 'tasks', taskId, 'comments', commentId);
    const csnap = await getDoc(cref);
    if (!csnap.exists()) throw apiError('Comment not found', 404);
    if (csnap.data().authorId !== u.uid && !isAdmin) throw apiError('You can only delete your own comments', 403);
    await deleteDoc(cref);
    await updateDoc(doc(db, 'tasks', taskId), { commentCount: increment(-1) });
    return { data: { message: 'Comment deleted' } };
  },
};

/*
 * Notes belong to their owner, who can share them with teammates (people in
 * one of the owner's teams) as viewers or editors. firestore.rules enforces the
 * same access on the server.
 *
 *   sharedWith: uids who can read the note
 *   editorIds:  the subset of sharedWith who can also change title and content
 *   pinnedBy:   uids who pinned it; pins are personal
 */

const NOTE_ROLES = ['view', 'edit'];

function noteDocToNote(id, data, uid) {
  const sharedWith = data.sharedWith || [];
  const editorIds = data.editorIds || [];
  const isOwner = data.ownerId === uid;
  return {
    id,
    ownerId: data.ownerId,
    title: data.title || '',
    content: data.content || '',
    // `pinned` is the pre-sharing field, set only by owners.
    pinned: (data.pinnedBy || []).includes(uid) || (isOwner && !!data.pinned),
    role: isOwner ? 'owner' : editorIds.includes(uid) ? 'editor' : 'viewer',
    sharedWith,
    editorIds,
    updatedBy: data.updatedBy || data.ownerId,
    // Pending server timestamps are null locally; treat them as "now".
    createdAt: tsToIso(data.createdAt) || new Date().toISOString(),
    updatedAt: tsToIso(data.updatedAt) || new Date().toISOString(),
  };
}

/** Loads a note the current user can see, with their role in it. */
async function requireNoteAccess(noteId) {
  const u = await requireAuth();
  const ref = doc(getDb(), 'notes', noteId);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    if (err?.code === 'permission-denied') throw apiError('Note not found', 404);
    throw err;
  }
  if (!snap.exists()) throw apiError('Note not found', 404);
  const note = noteDocToNote(snap.id, snap.data(), u.uid);
  if (note.role !== 'owner' && !note.sharedWith.includes(u.uid)) throw apiError('Note not found', 404);
  return { u, ref, note };
}

function noteContentPatch(body) {
  const patch = {};
  if (body.title !== undefined) patch.title = normalizeNoteTitle(body.title);
  if (body.content !== undefined) {
    const content = String(body.content || '');
    const err = validateNoteContent(content);
    if (err) throw apiError(err, 413);
    patch.content = content;
  }
  return patch;
}

/** The user's teammates: everyone sharing at least one team with them, except themselves. */
async function listTeammates(uid) {
  const db = getDb();
  const me = await getDoc(doc(db, 'users', uid));
  const teamIds = [...new Set(me.data()?.teamIds || [])];
  if (!teamIds.length) return [];
  const byId = new Map();
  // array-contains-any accepts at most 30 values per query.
  for (let i = 0; i < teamIds.length; i += 30) {
    const snap = await getDocs(
      query(collection(db, 'users'), where('teamIds', 'array-contains-any', teamIds.slice(i, i + 30)))
    );
    snap.forEach((d) => {
      const data = d.data();
      if (d.id === uid || data.disabled || (data.roles || []).includes('client')) return;
      byId.set(d.id, {
        id: d.id,
        name: fullName(data.firstName, data.lastName, data.email),
        email: data.email || '',
      });
    });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export const firebaseNotesApi = {
  /**
   * Live list of the user's own notes plus notes shared with them.
   * Returns an unsubscribe function.
   */
  subscribeNotes(onChange, onError) {
    const uid = getFirebaseAuth().currentUser?.uid;
    if (!uid) {
      onError?.(apiError('Unauthorized', 401));
      return () => {};
    }
    const col = collection(getDb(), 'notes');
    const parts = { own: null, shared: null };
    const emit = () => {
      if (!parts.own || !parts.shared) return; // wait until both queries have answered
      const byId = new Map();
      [...parts.own, ...parts.shared].forEach((n) => byId.set(n.id, n));
      onChange([...byId.values()]);
    };
    const listen = (key, q) =>
      onSnapshot(
        q,
        (snap) => {
          parts[key] = snap.docs.map((d) => noteDocToNote(d.id, d.data({ serverTimestamps: 'estimate' }), uid));
          emit();
        },
        (err) => onError?.(err)
      );
    const unsubs = [
      listen('own', query(col, where('ownerId', '==', uid))),
      listen('shared', query(col, where('sharedWith', 'array-contains', uid))),
    ];
    return () => unsubs.forEach((fn) => fn());
  },

  async createNote(body = {}) {
    const u = await requireAuth();
    const ref = doc(collection(getDb(), 'notes'));
    const data = {
      title: '',
      content: '',
      ...noteContentPatch(body),
      ownerId: u.uid,
      sharedWith: [],
      editorIds: [],
      pinnedBy: [],
      updatedBy: u.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, data);
    // serverTimestamp() sentinels aren't readable locally; noteDocToNote maps null to "now".
    return { data: { note: noteDocToNote(ref.id, { ...data, createdAt: null, updatedAt: null }, u.uid) } };
  },

  /** Title and/or content. Owners and editors only. */
  async updateNote(id, body) {
    const { u, ref, note } = await requireNoteAccess(id);
    if (note.role === 'viewer') throw apiError('You can view this note but not edit it', 403);
    const patch = noteContentPatch(body);
    if (!Object.keys(patch).length) return { data: { id } };
    await updateDoc(ref, { ...patch, updatedBy: u.uid, updatedAt: serverTimestamp() });
    return { data: { id } };
  },

  /** Pins are personal, so anyone who can see a note may pin it for themselves. */
  async setPinned(id, pinned) {
    const { u, ref, note } = await requireNoteAccess(id);
    const patch = { pinnedBy: pinned ? arrayUnion(u.uid) : arrayRemove(u.uid) };
    if (note.role === 'owner') patch.pinned = false; // retire the pre-sharing field
    await updateDoc(ref, patch);
    return { data: { id } };
  },

  async listTeammates() {
    const u = await requireAuth();
    return { data: { users: await listTeammates(u.uid) } };
  },

  /** Display names for user ids (note owners, last editors). */
  async getUserNames(ids) {
    await requireAuth();
    const cache = {};
    const users = await Promise.all([...new Set(ids)].filter(Boolean).map((id) => getUserMini(id, cache)));
    return { data: { users: users.map((x) => ({ id: x.id, name: x.fullName || x.email || 'Someone' })) } };
  },

  /**
   * Owner only. Replaces who has access with `shares` ([{ userId, role }]);
   * each person must be the owner's teammate.
   */
  async shareNote(id, shares) {
    const { u, ref, note } = await requireNoteAccess(id);
    if (note.role !== 'owner') throw apiError('Only the owner can change who has access', 403);
    const allowed = new Set((await listTeammates(u.uid)).map((x) => x.id));
    const roleById = new Map();
    for (const s of Array.isArray(shares) ? shares : []) {
      if (!s || !NOTE_ROLES.includes(s.role)) throw apiError('Invalid access level', 400);
      // Someone already shared with may have left the team since; keeping them is fine.
      if (!allowed.has(s.userId) && !note.sharedWith.includes(s.userId)) {
        throw apiError('Notes can only be shared with people in your teams', 400);
      }
      roleById.set(s.userId, s.role);
    }
    const sharedWith = [...roleById.keys()];
    const editorIds = sharedWith.filter((uid) => roleById.get(uid) === 'edit');
    await updateDoc(ref, { sharedWith, editorIds });
    return { data: { id, sharedWith, editorIds } };
  },

  /** A recipient removes a shared note from their own list. */
  async leaveNote(id) {
    const { u, ref, note } = await requireNoteAccess(id);
    if (note.role === 'owner') throw apiError('Owners delete notes instead of leaving them', 400);
    await updateDoc(ref, {
      sharedWith: arrayRemove(u.uid),
      editorIds: arrayRemove(u.uid),
      pinnedBy: arrayRemove(u.uid),
    });
    return { data: { id } };
  },

  async deleteNote(id) {
    const { ref, note } = await requireNoteAccess(id);
    if (note.role !== 'owner') throw apiError('Only the owner can delete this note', 403);
    await deleteDoc(ref);
    return { data: { message: 'Note deleted' } };
  },
};

export const firebaseTeamsApi = {
  async listTeams() {
      await requireAuth();
      const db = getDb();
      const snap = await getDocs(collection(db, 'teams'));
      const teams = [];
      snap.forEach((d) => teams.push({ _id: d.id, id: d.id, ...d.data() }));
      return { data: { teams } };
    },

  async getTeam(id) {
      await requireAuth();
      const db = getDb();
      const snap = await getDoc(doc(db, 'teams', id));
      if (!snap.exists()) throw apiError('Team not found', 404);
      return { data: { team: { _id: id, id, ...snap.data() } } };
    },

  async createTeam(body) {
      await requireAdmin();
      const db = getDb();
      const tref = doc(collection(db, 'teams'));
      await setDoc(tref, {
        name: body.name,
        description: body.description || '',
        color: body.color || '#3b82f6',
        icon: body.icon || 'users',
        permissions: body.permissions || [],
        createdAt: serverTimestamp(),
      });
      const snap = await getDoc(tref);
      return { data: { team: { _id: tref.id, id: tref.id, ...snap.data() } } };
    },

  async updateTeam(id, body) {
      await requireAdmin();
      const db = getDb();
      const ref = doc(db, 'teams', id);
      await updateDoc(ref, {
        ...body,
        updatedAt: serverTimestamp(),
      });
      const snap = await getDoc(ref);
      return { data: { team: { _id: id, id, ...snap.data() } } };
    },

  async deleteTeam(id) {
      await requireAdmin();
      const db = getDb();
      await deleteDoc(doc(db, 'teams', id));
      return { data: { message: 'Deleted' } };
    },

  getAvailablePermissions() {
      return Promise.resolve({ data: { permissions: AVAILABLE_PERMISSIONS } });
    },
};

async function listUsersHydrated() {
  const db = getDb();
  const teamsById = await loadTeamsById();
  const snap = await getDocs(collection(db, 'users'));
  const users = [];
  snap.forEach((d) => {
    const data = d.data();
    if (data.disabled) return;
    users.push(userDocToAppUser(data, d.id, teamsById));
  });
  return users;
}

async function userDocPublic(data, uid) {
  const teamsById = await loadTeamsById();
  return userDocToAppUser(data, uid, teamsById);
}

/** A client must be linked to an existing project: their tickets are filed there. */
async function assertSupportProject(projectId) {
  const id = String(projectId || '').trim();
  if (!id) throw apiError("Choose the project this client's support tickets go to", 400);
  const snap = await getDoc(doc(getDb(), 'projects', id));
  if (!snap.exists()) throw apiError('Support project not found', 404);
  return id;
}

export const firebaseAdminApi = {
  async listUsers() {
      await requireAdmin();
      const users = await listUsersHydrated();
      return { data: { users } };
    },

  async createUser(body) {
      await requireAdmin();
      const email = body.email.trim().toLowerCase();
      const password = body.password;
      if (!password || password.length < 6) {
        throw apiError('Password must be at least 6 characters', 400);
      }
      const roles = normalizeRoles(body.roles);
      const isClientUser = roles.includes('client');
      // Validate before creating the auth account so a bad project can't leave an orphan login.
      const supportProjectId = isClientUser ? await assertSupportProject(body.supportProjectId) : '';
      let uid;
      try {
        uid = await authRestSignUp(email, password);
      } catch (e) {
        throw e;
      }
      const db = getDb();
      await setDoc(doc(db, 'users', uid), {
        email,
        firstName: body.firstName || '',
        lastName: body.lastName || '',
        roles,
        teamIds: isClientUser
          ? []
          : (body.teams || []).map((t) => (typeof t === 'string' ? t : t._id || t.id)),
        ...(isClientUser ? { supportProjectId } : {}),
        mustChangePassword: true,
        createdAt: serverTimestamp(),
      });
      const usnap = await getDoc(doc(db, 'users', uid));
      const user = await userDocPublic(usnap.data(), uid);
      return { data: { user } };
    },

  async updateUser(id, body) {
      await requireAdmin();
      const db = getDb();
      const ref = doc(db, 'users', id);
      const snap = await getDoc(ref);
      if (!snap.exists()) throw apiError('User not found', 404);
      const authUser = getFirebaseAuth().currentUser;
      if (body.password && authUser && authUser.uid === id && body.password.length >= 6) {
        await updatePassword(authUser, body.password);
      }
      const patch = {
        firstName: body.firstName,
        lastName: body.lastName,
        roles: body.roles === undefined ? undefined : normalizeRoles(body.roles),
      };
      const finalRoles = patch.roles || snap.data().roles || [];
      if (finalRoles.includes('client')) {
        if (body.supportProjectId !== undefined || !snap.data().supportProjectId) {
          patch.supportProjectId = await assertSupportProject(body.supportProjectId);
        }
      } else if (snap.data().supportProjectId) {
        patch.supportProjectId = '';
      }
      if (patch.roles?.includes('client')) {
        patch.teamIds = [];
        patch.directPermissions = [];
      } else if (body.teams) {
        patch.teamIds = body.teams.map((t) => (typeof t === 'string' ? t : t._id || t.id));
      }
      if (body.email && body.email.trim().toLowerCase() !== snap.data().email) {
        patch.email = body.email.trim().toLowerCase();
      }
      Object.keys(patch).forEach((k) => patch[k] === undefined && delete patch[k]);
      if (Object.keys(patch).length) {
        await updateDoc(ref, patch);
      }
      const next = await getDoc(ref);
      const user = await userDocPublic(next.data(), id);
      return { data: { user } };
    },

  async deleteUser(id) {
      await requireAdmin();
      const db = getDb();
      const ref = doc(db, 'users', id);
      await updateDoc(ref, { disabled: true, disabledAt: serverTimestamp() });
      return { data: { message: 'User disabled' } };
    },

  async updateUserRoles(id, roles) {
      return firebaseAdminApi.updateUser(id, { roles });
    },

  async updateUserTeams(id, teams) {
      return firebaseAdminApi.updateUser(id, { teams });
    },

  async updateUserPermissions(id, permissions) {
      await requireAdmin();
      const db = getDb();
      await updateDoc(doc(db, 'users', id), { directPermissions: permissions || [] });
      const snap = await getDoc(doc(db, 'users', id));
      const user = await userDocPublic(snap.data(), id);
      return { data: { user } };
    },

  async getAllTasks(params = {}) {
      await requireAdmin();
      const db = getDb();
      const snap = await getDocs(
        query(collection(db, 'tasks'), where('isArchived', '==', false))
      );
      let docs = [];
      snap.forEach((d) => docs.push({ id: d.id, data: d.data() }));
      const page = Math.max(1, parseInt(params.page, 10) || 1);
      const pageSize = Math.min(100, parseInt(params.limit, 10) || 20);
      if (params.status) docs = docs.filter(({ data }) => data.status === params.status);
      if (params.priority) docs = docs.filter(({ data }) => data.priority === params.priority);
      const search = (params.search || '').trim().toLowerCase();
      if (search) {
        docs = docs.filter(({ data }) => {
          const t = (data.title || '').toLowerCase();
          const desc = (data.description || '').toLowerCase();
          return t.includes(search) || desc.includes(search);
        });
      }
      const sortBy = params.sortBy || 'createdAt';
      const sortMult = params.sortOrder === 'asc' ? 1 : -1;
      docs.sort((a, b) => {
        const av = a.data[sortBy]?.toMillis?.() ?? a.data[sortBy];
        const bv = b.data[sortBy]?.toMillis?.() ?? b.data[sortBy];
        if (av < bv) return -1 * sortMult;
        if (av > bv) return 1 * sortMult;
        return 0;
      });
      const total = docs.length;
      const pages = Math.max(1, Math.ceil(total / pageSize));
      const slice = docs.slice((page - 1) * pageSize, page * pageSize);
      const tasks = await Promise.all(
        slice.map(({ id, data }) => hydrateTaskDoc(id, data))
      );
      return {
        data: {
          tasks,
          pagination: { current: page, pages, total },
        },
      };
    },

  async getTaskStats() {
      await requireAdmin();
      const db = getDb();
      const snap = await getDocs(
        query(collection(db, 'tasks'), where('isArchived', '==', false))
      );
      let pending = 0;
      let inProgress = 0;
      let completed = 0;
      snap.forEach((d) => {
        const s = d.data().status;
        if (s === 'pending') pending += 1;
        else if (s === 'in-progress') inProgress += 1;
        else if (s === 'completed') completed += 1;
      });
      return {
        data: {
          overview: {
            total: snap.size,
            pending,
            inProgress,
            completed,
          },
        },
      };
    },

  async assignTask(taskId, userId) {
      await requireAdmin();
      const db = getDb();
      const tref = doc(db, 'tasks', taskId);
      const snap = await getDoc(tref);
      if (!snap.exists()) throw apiError('Task not found', 404);
      const existing = snap.data();
      await updateDoc(tref, {
        userId,
        assigneeIds: [userId],
        updatedAt: serverTimestamp(),
        history: [
          ...(existing.history || []),
          {
            action: 'admin_assign',
            actor: getFirebaseAuth().currentUser.uid,
            changes: { userId },
            timestamp: new Date().toISOString(),
          },
        ],
      });
      const next = await getDoc(tref);
      const task = await hydrateTaskDoc(taskId, next.data());
      return { data: { task } };
    },

  async updateTask(taskId, taskData) {
      await requireAdmin();
      const db = getDb();
      const tref = doc(db, 'tasks', taskId);
      const snap = await getDoc(tref);
      if (!snap.exists()) throw apiError('Task not found', 404);
      const existing = snap.data();
      const fields = {};
      Object.keys(taskData || {}).forEach((k) => {
        if (taskData[k] !== undefined && k !== 'history') fields[k] = taskData[k];
      });
      await updateDoc(tref, {
        ...fields,
        updatedAt: serverTimestamp(),
        history: [
          ...(existing.history || []),
          {
            action: 'admin_update',
            actor: getFirebaseAuth().currentUser.uid,
            changes: taskData,
            timestamp: new Date().toISOString(),
          },
        ],
      });
      const next = await getDoc(tref);
      return { data: await hydrateTaskDoc(taskId, next.data()) };
    },
};

/* ------------------------------------------------------------------ support */

export const SUPPORT_MAX_STEPS = 20;
export const SUPPORT_MAX_IMAGES_PER_STEP = 5;
const SUPPORT_DESCRIPTION_MAX_BYTES = 900_000;

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Plain text → Quill-compatible paragraphs (one <p> per line). */
function textToParagraphs(text) {
  return String(text)
    .split(/\r?\n/)
    .map((line) => `<p>${line.trim() ? escapeHtml(line) : '<br>'}</p>`)
    .join('');
}

function isSafeImageDataUrl(v) {
  return typeof v === 'string' && /^data:image\/(png|jpe?g|gif|webp|bmp);base64,[A-Za-z0-9+/=]+$/.test(v);
}

function firstLine(text) {
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean)?.slice(0, 120) || '';
}

function imagesHtml(images, alt) {
  return images.map((src) => `<p><img src="${src}" alt="${alt}"></p>`).join('');
}

/** Task body: who asked, the request (text + photos), and, for a multi-issue request, that issue. */
function buildSupportTaskHtml({ requester, subject, description, images, step, index, total }) {
  const who = escapeHtml(requester.fullName || requester.email || 'a user');
  const email = requester.email && requester.fullName ? ` (${escapeHtml(requester.email)})` : '';
  let html = `<p><strong>Support request from ${who}${email}</strong></p>`;
  if (step) {
    html += `<p><strong>Issue ${index + 1} of ${total}</strong> in "${escapeHtml(subject)}"</p>`;
    if (step.text) html += textToParagraphs(step.text);
    html += imagesHtml(step.images, `Issue ${index + 1} attachment`);
    if (description || images.length) html += '<p><br></p><p><strong>Request details</strong></p>';
  }
  if (description) html += textToParagraphs(description);
  html += imagesHtml(images, 'Request attachment');
  return html;
}

/**
 * Support tickets are stored as ordinary tasks owned by and assigned to the
 * project owner, tagged with `source: 'support'` and the `requesterId`.
 * The requester is deliberately NOT userId/assignee, so the ticket doesn't
 * appear on their own board — they see it only on /support.
 */
export const firebaseSupportApi = {
  /** Every project, for the ticket's project picker. */
  async listProjects() {
    await requireSupportAccess();
    const snap = await getDocs(collection(getDb(), 'projects'));
    const projects = snap.docs
      .map((d) => projectDocToProject(d.id, d.data()))
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    return { data: { projects } };
  },

  /**
   * Files a ticket into the requester's assigned support project.
   * Each issue (`steps`) becomes its own task; a single issue, or a legacy
   * description-only request, is one task named after the subject. All tasks
   * of a ticket share `supportTicketId`.
   */
  async createTicket(body) {
    const u = await requireSupportAccess();
    const db = getDb();
    const subject = String(body?.subject || '').trim().slice(0, 140);
    const description = String(body?.description || '').trim().slice(0, 20_000);
    if (!subject) throw apiError('Tell us what you need help with', 400);

    const descriptionImages = (Array.isArray(body?.images) ? body.images : []).slice(0, SUPPORT_MAX_IMAGES_PER_STEP);
    const rawSteps = Array.isArray(body?.steps) ? body.steps : [];
    if (rawSteps.length > SUPPORT_MAX_STEPS) {
      throw apiError(`Up to ${SUPPORT_MAX_STEPS} issues per request`, 400);
    }
    const steps = rawSteps
      .map((s) => ({
        text: String(s?.text || '').trim().slice(0, 2000),
        images: (Array.isArray(s?.images) ? s.images : []).slice(0, SUPPORT_MAX_IMAGES_PER_STEP),
      }))
      .filter((s) => s.text || s.images.length);
    const allImages = [...descriptionImages, ...steps.flatMap((s) => s.images)];
    if (allImages.some((src) => !isSafeImageDataUrl(src))) {
      throw apiError('One of the attached images is not a supported format', 400);
    }
    if (!description && !descriptionImages.length && !steps.length) {
      throw apiError('Describe at least one issue', 400);
    }

    const usnap = await getDoc(doc(db, 'users', u.uid));
    const projectId = usnap.data()?.supportProjectId;
    if (!projectId) {
      throw apiError('Your account is not linked to a project yet. Please contact your administrator.', 400);
    }
    const psnap = await getDoc(doc(db, 'projects', projectId));
    if (!psnap.exists()) {
      throw apiError('Your support project no longer exists. Please contact your administrator.', 404);
    }
    const ownerId = psnap.data().ownerId;
    if (!ownerId) throw apiError('This project has no owner to send the request to', 400);

    const requester = await getUserMini(u.uid, {});
    const intro = { requester, subject, description, images: descriptionImages };
    // One issue and no separate description is just a plain request: one task named after the subject.
    const single = steps.length === 1 && !description && !descriptionImages.length;
    const parts = single
      ? [{ title: subject, html: buildSupportTaskHtml({ ...intro, description: steps[0].text, images: steps[0].images }) }]
      : steps.length
      ? steps.map((step, i) => ({
          title: firstLine(step.text) || `${subject} (issue ${i + 1})`,
          html: buildSupportTaskHtml({ ...intro, step, index: i, total: steps.length }),
        }))
      : [{ title: subject, html: buildSupportTaskHtml(intro) }];
    if (parts.some((part) => new TextEncoder().encode(part.html).length > SUPPORT_DESCRIPTION_MAX_BYTES)) {
      throw apiError('Request is too large. Remove some photos or use smaller ones.', 400);
    }

    const columns = await loadKanbanColumnsNormalized();
    const ticketId = doc(collection(db, 'tasks')).id;
    const batch = writeBatch(db);
    parts.forEach((part, i) => {
      batch.set(doc(collection(db, 'tasks')), {
        title: part.title,
        description: part.html,
        status: columns[0]?.id || 'pending',
        priority: 'medium',
        dueDate: null,
        projectId,
        userId: ownerId,
        assigneeIds: [ownerId],
        source: 'support',
        requesterId: u.uid,
        supportTicketId: ticketId,
        supportSubject: subject,
        supportStep: i + 1,
        supportStepCount: parts.length,
        isArchived: false,
        history: [
          {
            action: 'created',
            actor: u.uid,
            changes: { source: 'support', title: part.title },
            timestamp: new Date().toISOString(),
          },
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    return { data: { ticket: { id: ticketId, taskCount: parts.length } } };
  },

  /** The current user's tickets: their tasks grouped by ticket, with progress. */
  async listMyTickets() {
    const u = await requireSupportAccess();
    const db = getDb();
    const [snap, columns, projSnap] = await Promise.all([
      getDocs(query(collection(db, 'tasks'), where('requesterId', '==', u.uid))),
      loadKanbanColumnsNormalized(),
      getDocs(collection(db, 'projects')),
    ]);
    const colById = Object.fromEntries(columns.map((c) => [c.id, c]));
    const projById = Object.fromEntries(projSnap.docs.map((d) => [d.id, d.data()]));
    const groups = new Map();
    snap.docs.forEach((d) => {
      const t = d.data();
      const key = t.supportTicketId || d.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    });
    const tickets = [...groups.entries()]
      .map(([id, tasks]) => {
        const first = tasks[0];
        const proj = projById[first.projectId];
        const isDone = (t) => !!(colById[t.status]?.isDone || t.isArchived);
        const done = tasks.filter(isDone).length;
        const col = colById[first.status];
        const steps = [...tasks]
          .sort((a, b) => (a.supportStep || 0) - (b.supportStep || 0))
          .map((t) => ({
            title: t.title || '',
            done: isDone(t),
            status: colById[t.status]?.label || t.status || 'Open',
            statusColor: colById[t.status]?.color,
          }));
        const single = tasks.length === 1;
        return {
          id,
          subject: first.supportSubject || first.title || '',
          projectName: proj?.name || 'Deleted project',
          projectColor: proj?.color || '#64748b',
          stepCount: tasks.length,
          doneCount: done,
          steps,
          status: single ? col?.label || first.status || 'Open' : `${done}/${tasks.length} done`,
          statusColor: single ? col?.color : undefined,
          isResolved: done === tasks.length,
          createdAt: tsToIso(first.createdAt) || new Date().toISOString(),
        };
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return { data: { tickets } };
  },
};
