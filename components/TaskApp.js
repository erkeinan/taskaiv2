'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { strings, textDir, localeOf, isLang } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import Icon from './Icon';
import { callAI, timeZone } from '@/lib/ai';
import { prepareFile } from '@/lib/media';
import { dueLabel, isLate, partsToDue } from '@/lib/dates';
import { DEFAULT_PREFS, applyPrefs, mergePrefs, prefsToProfile, upgradePrefs } from '@/lib/prefs';
import { normalizeRule, repeatLabel } from '@/lib/recurrence';
import Login, { LogoIcon } from './Login';
import TaskRow from './TaskRow';
import Celebration from './Celebration';
import Sheet from './Sheet';
import TaskPage from './TaskPage';
import SettingsSheet from './SettingsSheet';
import AssistantChat from './AssistantChat';
import DateSheet from './DateSheet';
import RemindSheet from './RemindSheet';
import MemorySheet from './MemorySheet';
import Home from './Home';
import TaskCard from './TaskCard';
import { tagColor } from '@/lib/tags';

// Only the columns the list shows. Never the whole row set, never in a loop.
const COLS =
  'id,workspace_id,title,kind,status,priority,due_at,due_has_time,snoozed_until,needs_answer,source_kind,category,assignee_name,follow,recurrence,occurrence_of,steps_total,steps_done,preview,completed_at,archived_at,deleted_at,created_at,updated_at';
const DEFAULT_CATEGORIES = ['Work', 'Personal', 'Family', 'Home', 'Finance', 'Health', 'Shopping'];

function readLocal(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}
function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the app still works online */
  }
}
const visible = (task) => !task.deleted_at && !task.archived_at;
const safeName = (name) => name.replace(/[^\w.\-]+/g, '_').slice(-80) || 'file';
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export default function TaskApp() {
  const [lang, setLang] = useState('en');
  const [session, setSession] = useState(undefined);
  const [workspaceId, setWorkspaceId] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [archived, setArchived] = useState(null);
  const [filter, setFilter] = useState('inbox');
  const [text, setText] = useState('');
  const [online, setOnline] = useState(true);
  const [error, setError] = useState('');
  const [justDone, setJustDone] = useState(null);
  const [celebrate, setCelebrate] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [ai, setAi] = useState(null);
  const [view, setView] = useState(null); // {type:'assistant'} | {type:'task', id}
  const [pending, setPending] = useState(null);
  const [dateFor, setDateFor] = useState(null);
  const [remindFor, setRemindFor] = useState(null);
  const [profileReady, setProfileReady] = useState(false);
  const [askMemory, setAskMemory] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [alerts, setAlerts] = useState('off');
  const [lastChat, setLastChat] = useState(null);
  const [wide, setWide] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [joinToken, setJoinToken] = useState(null);
  const [invite, setInvite] = useState(null); // { title, shared_by_name } shown before signing in
  const [receivedIds, setReceivedIds] = useState(() => new Set()); // tasks others shared with me
  const [sharingIds, setSharingIds] = useState(() => new Set()); // my tasks that others joined
  const [toast, setToast] = useState('');
  const cameraRef = useRef(null);
  const chipsRef = useRef(null);
  const fileRef = useRef(null);
  const prefsTimer = useRef(null);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const t = strings[lang];
  const uiDir = lang === 'he' ? 'rtl' : 'ltr';
  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  }, []);
  const endCelebrate = useCallback(() => setCelebrate(false), []);
  const userId = session?.user?.id ?? null;

  // ---- language, prefs, layout size ----
  useEffect(() => {
    const savedLang = readLocal('taskai.lang', null);
    setLang(isLang(savedLang) ? savedLang : (navigator.language || 'en').slice(0, 2) === 'es' ? 'es' : (navigator.language || '').startsWith('he') ? 'he' : 'en');
    const savedPrefs = readLocal('taskai.prefs', {});
    setPrefs(upgradePrefs({ ...DEFAULT_PREFS, ...savedPrefs }, savedPrefs));
    const cached = readLocal('taskai.chat', []);
    if (cached.length) setLastChat(cached.at(-1));
    const a = readLocal('taskai.alerts', 'off');
    if (typeof Notification !== 'undefined') {
      if (a === 'on' && Notification.permission === 'granted') setAlerts('on');
      else if (Notification.permission === 'denied') setAlerts('blocked');
    }
    const mq = window.matchMedia('(min-width: 900px)');
    const onSize = () => setWide(mq.matches);
    onSize();
    mq.addEventListener?.('change', onSize);
    return () => mq.removeEventListener?.('change', onSize);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = uiDir;
  }, [lang, uiDir]);
  useEffect(() => {
    applyPrefs(prefs);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq || prefs.theme !== 'system') return undefined;
    const onChange = () => applyPrefs(prefs);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [prefs]);

  function updatePrefs(next) {
    setPrefs(next);
    writeLocal('taskai.prefs', next);
    // one save when the changes stop (dragging in the color picker sends many)
    clearTimeout(prefsTimer.current);
    if (userId) prefsTimer.current = setTimeout(() => getSupabase().from('profiles').update(prefsToProfile(next)).eq('id', userId).then(() => {}), 500);
  }

  // ---- service worker, online state, clock ----
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    const tick = setInterval(() => setNow(Date.now()), 60000);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      clearInterval(tick);
    };
  }, []);

  // ---- open / close the right panel; the phone's back button closes it ----
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    const onPop = () => {
      if (viewRef.current) setView(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  function openView(v) {
    if (!viewRef.current && !wide) window.history.pushState({ taskai: 'view' }, '');
    setView(v);
  }
  function closeView() {
    if (window.history.state?.taskai === 'view') window.history.back();
    else setView(null);
  }

  // ---- auth ----
  useEffect(() => {
    let supabase;
    try {
      supabase = getSupabase();
    } catch (e) {
      setError(e.message);
      setSession(null);
      return undefined;
    }
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  // ---- workspace, profile, AI connection (small reads, once per sign-in) ----
  useEffect(() => {
    if (!userId) {
      setWorkspaceId(null);
      setAi(null);
      return;
    }
    const cachedWs = readLocal(`taskai.ws.${userId}`, null);
    if (cachedWs) setWorkspaceId(cachedWs);
    setAi(readLocal(`taskai.ai.${userId}`, null));
    const supabase = getSupabase();
    supabase
      .from('workspaces')
      .select('id')
      .eq('owner_id', userId)
      .eq('kind', 'personal')
      .maybeSingle()
      .then(({ data }) => {
        if (data?.id) {
          setWorkspaceId(data.id);
          writeLocal(`taskai.ws.${userId}`, data.id);
        }
      });
    supabase
      .from('profiles')
      .select('locale,theme,accent,celebration,remind_minutes,time_zone,prefs,display_name')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        setDisplayName(data.display_name || '');
        // a language chosen on this device wins (for example on the sign-in screen); otherwise use the account's
        const local = readLocal('taskai.lang', null);
        if (isLang(local) && local !== data.locale) supabase.from('profiles').update({ locale: local }).eq('id', userId).then(() => {});
        else if (!isLang(local) && isLang(data.locale)) {
          setLang(data.locale);
          writeLocal('taskai.lang', data.locale);
        }
        const merged = mergePrefs(data);
        setPrefs(merged);
        writeLocal('taskai.prefs', merged);
        setProfileReady(true);
        const tz = timeZone();
        if (tz && tz !== data.time_zone) supabase.from('profiles').update({ time_zone: tz }).eq('id', userId).then(() => {});
      });
    callAI({ action: 'get-settings' })
      .then((res) => {
        setAi(res);
        writeLocal(`taskai.ai.${userId}`, res);
      })
      .catch(() => {});
  }, [userId]);

  const updateAi = (res) => {
    setAi(res);
    if (userId) writeLocal(`taskai.ai.${userId}`, res);
  };

  // one live change to one task row
  const onTaskChange = useCallback((payload) => {
    setTasks((prev) => {
      if (payload.eventType === 'DELETE') return prev.filter((x) => x.id !== payload.old.id);
      const row = payload.new;
      if (!visible(row)) return prev.filter((x) => x.id !== row.id);
      const slim = Object.fromEntries(COLS.split(',').map((k) => [k, row[k]]));
      const i = prev.findIndex((x) => x.id === row.id);
      if (i === -1) return [slim, ...prev];
      const next = prev.slice();
      next[i] = { ...prev[i], ...slim };
      return next;
    });
  }, []);

  // ---- tasks: saved copy at once, one load, then only live changes ----
  useEffect(() => {
    if (!workspaceId) return undefined;
    setTasks(readLocal(`taskai.tasks.${workspaceId}`, []));
    const supabase = getSupabase();
    let cancelled = false;
    supabase
      .from('tasks')
      .select(COLS)
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null)
      .is('archived_at', null)
      .order('created_at', { ascending: false })
      .limit(300)
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) {
          if (navigator.onLine) setError(err.message);
          return;
        }
        setTasks((prev) => [...data, ...prev.filter((x) => x.workspace_id !== workspaceId)]);
      });
    const channel = supabase
      .channel(`tasks-${workspaceId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `workspace_id=eq.${workspaceId}` }, onTaskChange)
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [workspaceId]);

  useEffect(() => {
    if (workspaceId) writeLocal(`taskai.tasks.${workspaceId}`, tasks);
  }, [tasks, workspaceId]);

  // ---- shared tasks: ones others shared with me, and mine that others joined ----
  const loadShares = useCallback(async () => {
    if (!userId || !workspaceId) return;
    const supabase = getSupabase();
    const { data: shares } = await supabase.from('task_shares').select('task_id,recipient_id,shared_by,status').in('status', ['accepted', 'done']).limit(500);
    const received = new Set();
    const sharing = new Set();
    for (const sh of shares || []) {
      if (sh.recipient_id === userId) received.add(sh.task_id);
      else sharing.add(sh.task_id);
    }
    setReceivedIds(received);
    setSharingIds(sharing);
    if (!received.size) {
      setTasks((prev) => prev.filter((x) => x.workspace_id === workspaceId));
      return;
    }
    const { data } = await supabase.from('tasks').select(COLS).in('id', [...received]).is('deleted_at', null);
    setTasks((prev) => [...prev.filter((x) => x.workspace_id === workspaceId), ...(data || []).filter(visible)]);
  }, [userId, workspaceId]);
  useEffect(() => {
    loadShares();
  }, [loadShares]);
  // live changes to tasks shared with me
  const receivedKey = [...receivedIds].sort().join(',');
  useEffect(() => {
    if (!receivedKey) return undefined;
    const supabase = getSupabase();
    const channel = supabase
      .channel(`shared-${receivedKey.length}-${receivedKey.slice(0, 36)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `id=in.(${receivedKey})` }, onTaskChange)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [receivedKey, onTaskChange]);
  // someone joined one of my tasks, or I joined one: refresh the small share list
  useEffect(() => {
    if (!userId) return undefined;
    const supabase = getSupabase();
    const channel = supabase
      .channel(`shares-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_shares' }, () => loadShares())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, loadShares]);

  // ---- invite links: ?join=<token> ----
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('join');
    if (fromUrl) {
      writeLocal('taskai.join', fromUrl);
      window.history.replaceState(null, '', '/');
    }
    const token = fromUrl || readLocal('taskai.join', null);
    if (!token) return;
    setJoinToken(token);
    getSupabase()
      .rpc('share_preview', { p_token: token })
      .then(({ data }) => {
        if (data?.[0]) setInvite(data[0]);
      });
  }, []);
  useEffect(() => {
    if (!joinToken || !userId || !workspaceId) return;
    (async () => {
      const supabase = getSupabase();
      const { data: taskId, error: err } = await supabase.rpc('accept_share', { p_token: joinToken });
      try {
        localStorage.removeItem('taskai.join');
      } catch {
        /* ignore */
      }
      setJoinToken(null);
      setInvite(null);
      if (err) {
        setError(err.message);
        return;
      }
      await loadShares();
      showToast(t.joined);
      openView({ type: 'task', id: taskId });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinToken, userId, workspaceId]);

  // archived tasks load only when that filter is opened
  useEffect(() => {
    if (filter !== 'archived' || !workspaceId) return;
    getSupabase()
      .from('tasks')
      .select(COLS)
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null)
      .not('archived_at', 'is', null)
      .order('archived_at', { ascending: false })
      .limit(100)
      .then(({ data }) =>
        setArchived((prev) => {
          // keep anything archived a moment ago that the server has not returned yet
          const ids = new Set((data || []).map((x) => x.id));
          return [...(prev || []).filter((x) => !ids.has(x.id) && x.archived_at), ...(data || [])];
        }),
      );
  }, [filter, workspaceId]);

  // ---- writes: change one row, ask for nothing back ----
  const patchTask = useCallback(
    async (id, patch) => {
      let before;
      setTasks((prev) =>
        prev
          .map((x) => {
            if (x.id !== id) return x;
            before = x;
            return { ...x, ...patch };
          })
          .filter(visible),
      );
      setArchived((prev) => (prev ? prev.map((x) => (x.id === id ? { ...x, ...patch } : x)).filter((x) => x.archived_at && !x.deleted_at) : prev));
      const { error: err } = await getSupabase().from('tasks').update(patch).eq('id', id);
      if (err) {
        setError(err.message || t.error);
        if (before) setTasks((prev) => [before, ...prev.filter((x) => x.id !== id)]);
      }
    },
    [t.error],
  );

  async function uploadFile(att, taskId) {
    const fileId = crypto.randomUUID();
    const ws = tasksRef.current.find((x) => x.id === taskId)?.workspace_id || workspaceId;
    const path = `${ws}/${fileId}-${safeName(att.name)}`;
    const supabase = getSupabase();
    const up = await supabase.storage.from('files').upload(path, att.blob, { contentType: att.mime, upsert: false });
    if (up.error) throw up.error;
    const { error: err } = await supabase.from('files').insert({
      id: fileId,
      workspace_id: ws,
      task_id: taskId,
      storage_path: path,
      name: att.name.slice(0, 255),
      mime: att.mime,
      size_bytes: att.blob.size,
    });
    if (err) throw err;
    return { id: fileId, name: att.name.slice(0, 255), mime: att.mime, storage_path: path };
  }

  // Apply what the assistant decided. Returns [{id, title, kind: 'created'|'updated'}].
  async function applyChatActions(actions) {
    const supabase = getSupabase();
    const refs = {};
    const saved = [];
    const titleOf = (id) => tasksRef.current.find((x) => x.id === id)?.title || saved.find((s) => s.id === id)?.title || '';
    const mark = (id) => {
      if (!saved.some((s) => s.id === id)) saved.push({ id, title: titleOf(id), kind: 'updated' });
    };
    for (const a of actions) {
      try {
        if (a.type === 'create_task') {
          const id = crypto.randomUUID();
          refs[a.ref] = id;
          const row = {
            id,
            workspace_id: workspaceId,
            title: String(a.title).slice(0, 500),
            kind: a.kind || 'single',
            status: 'open',
            priority: a.priority || 0,
            ...partsToDue(a.due, a.time),
            category: a.category || null,
            assignee_name: a.assignee || null,
            follow: !!a.assignee,
            recurrence: normalizeRule(a.repeat),
            details: [a.details, a.person ? `${t.person}: ${a.person}` : ''].filter(Boolean).join('\n\n').slice(0, 10000) || null,
            source_kind: 'chat',
          };
          setTasks((prev) => [{ ...row, details: undefined, steps_total: a.steps?.length || 0, steps_done: 0, created_at: new Date().toISOString() }, ...prev]);
          const { error: err } = await supabase.from('tasks').insert(row);
          if (err) throw err;
          if (a.steps?.length) {
            await supabase.from('task_steps').insert(a.steps.map((title, i) => ({ task_id: id, title: String(title).slice(0, 500), position: i + 1 })));
          }
          saved.push({ id, title: row.title, kind: 'created' });
          continue;
        }
        if (a.type === 'create_note') {
          const id = crypto.randomUUID();
          refs[a.ref] = id;
          const row = {
            id,
            workspace_id: workspaceId,
            title: String(a.title).slice(0, 500),
            kind: 'note',
            status: 'open',
            category: a.category || null,
            details: String(a.body || '').slice(0, 10000) || null,
            source_kind: 'chat',
          };
          setTasks((prev) => [{ ...row, details: undefined, preview: (a.body || '').slice(0, 120), steps_total: 0, steps_done: 0, created_at: new Date().toISOString() }, ...prev]);
          const { error: err } = await supabase.from('tasks').insert(row);
          if (err) throw err;
          saved.push({ id, title: row.title, kind: 'created', note: true });
          continue;
        }
        if (a.type === 'remember') {
          const fact = String(a.fact).slice(0, 2000);
          const { data: same } = await supabase.from('memory_facts').select('id').ilike('fact', fact.replace(/[%_\\]/g, (c) => `\\${c}`)).limit(1);
          if (!same?.length) await supabase.from('memory_facts').insert({ subject: a.subject || null, fact, category: 'other', source: 'chat' });
          continue;
        }
        const id = refs[a.task_id] || a.task_id;
        switch (a.type) {
          case 'add_step':
            await supabase.from('task_steps').insert({ task_id: id, title: String(a.title).slice(0, 500), position: Date.now() / 1000 });
            break;
          case 'add_update':
            await supabase.from('comments').insert({ task_id: id, kind: 'update', body: String(a.text).slice(0, 4000) });
            break;
          case 'set_due':
            await patchTask(id, partsToDue(a.due, a.time));
            break;
          case 'set_repeat':
            await patchTask(id, { recurrence: normalizeRule(a.repeat) });
            break;
          case 'set_category':
            await patchTask(id, { category: String(a.category).slice(0, 100) });
            break;
          case 'assign':
            await patchTask(id, { assignee_name: String(a.person).slice(0, 100), ...(receivedIds.has(id) ? {} : { follow: true }) });
            break;
          case 'complete':
            await patchTask(id, { status: 'done', completed_at: new Date().toISOString() });
            break;
          default:
            continue;
        }
        mark(id);
      } catch (e) {
        setError(e.message || t.error);
      }
    }
    return saved;
  }

  // ---- capture from the home screen ----
  function askAssistant(note, attachment, extra = {}) {
    setText('');
    setPending({ text: note, attachment, at: Date.now(), ...extra });
    openView({ type: 'assistant' });
  }

  // Task: the AI organizes it (date, list, link to an existing task); without AI it goes to the Inbox.
  function addAsTask() {
    const v = text.trim();
    if (!v) return;
    setFilter('all');
    if (ai?.hasKey) askAssistant(v, null, { mode: 'task' });
    else saveToInbox();
  }

  // Note: kept as written, at once. No AI round trip, no date questions.
  async function addAsNote() {
    const v = text.trim();
    if (!v || !workspaceId) return;
    const firstLine = v.split('\n')[0];
    const title = firstLine.length > 80 ? `${firstLine.slice(0, 77)}…` : firstLine;
    const row = { id: crypto.randomUUID(), workspace_id: workspaceId, title, kind: 'note', status: 'open', details: v !== title ? v.slice(0, 10000) : null, source_kind: 'text' };
    setText('');
    setFilter('notes');
    setTasks((prev) => [{ ...row, details: undefined, preview: row.details ? row.details.slice(0, 120) : null, steps_total: 0, steps_done: 0, created_at: new Date().toISOString() }, ...prev]);
    const { error: err } = await getSupabase().from('tasks').insert(row);
    if (err) {
      setError(err.message);
      setTasks((prev) => prev.filter((x) => x.id !== row.id));
    } else openView({ type: 'task', id: row.id, fresh: true });
  }

  function startVoice() {
    setText('');
    setPending({ voice: true, at: Date.now() });
    openView({ type: 'assistant' });
  }

  async function saveToInbox() {
    const title = text.trim();
    if (!title || !workspaceId) return;
    const row = { id: crypto.randomUUID(), workspace_id: workspaceId, title: title.slice(0, 500), status: 'inbox', kind: 'single', source_kind: 'text' };
    setText('');
    setFilter('all');
    setTasks((prev) => [{ ...row, steps_total: 0, steps_done: 0, created_at: new Date().toISOString() }, ...prev]);
    const { error: err } = await getSupabase().from('tasks').insert(row);
    if (err) {
      setError(err.message);
      setTasks((prev) => prev.filter((x) => x.id !== row.id));
    } else openView({ type: 'task', id: row.id, fresh: true });
  }

  async function attachFromHome(file, source) {
    try {
      askAssistant(text.trim(), await prepareFile(file, source));
    } catch (e) {
      setError(e.message);
    }
  }

  // Something shared from another app (Android share menu): the service worker kept it for us.
  useEffect(() => {
    if (!session || !workspaceId) return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('share')) return;
    window.history.replaceState(null, '', '/');
    (async () => {
      try {
        const cache = await caches.open('taskai-share');
        const meta = await cache.match('/share/meta');
        const info = meta ? await meta.json() : {};
        const fileRes = await cache.match('/share/file');
        await cache.delete('/share/meta');
        await cache.delete('/share/file');
        const note = [info.title, info.text, info.url].filter(Boolean).join('\n').trim();
        let att = null;
        if (fileRes) {
          const blob = await fileRes.blob();
          const name = decodeURIComponent(fileRes.headers.get('x-name') || 'shared');
          att = await prepareFile(new File([blob], name, { type: blob.type }), 'screenshot');
        }
        if (att || note) askAssistant(note, att);
      } catch (e) {
        setError(e.message || t.error);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, workspaceId]);

  useEffect(() => {
    if (!session || view?.type === 'assistant' || settingsOpen) return undefined;
    const onPaste = (e) => {
      for (const it of e.clipboardData?.items || []) {
        if (it.kind === 'file' && it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) {
            e.preventDefault();
            attachFromHome(f, 'screenshot');
            return;
          }
        }
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, view, settingsOpen, text]);

  function organizeWithAI(task, extra) {
    const note = [`${t.organizeAI}:`, task.title, extra?.source_text].filter(Boolean).join('\n');
    askAssistant(note, null);
  }

  // ---- task actions ----
  function markDone(task) {
    patchTask(task.id, { status: 'done', completed_at: new Date().toISOString(), snoozed_until: null });
    haptic('success');
    setCelebrate(true);
    if (task.workspace_id === workspaceId) setJustDone(task.id);
  }

  // leave a task someone shared with me (it stays for them)
  async function leaveTask(id) {
    if (view?.type === 'task' && view.id === id) closeView();
    setTasks((prev) => prev.filter((x) => x.id !== id));
    await getSupabase().from('task_shares').update({ status: 'declined' }).eq('task_id', id).eq('recipient_id', userId);
    loadShares();
  }

  async function saveDisplayName(name) {
    const v = name.trim().slice(0, 60);
    setDisplayName(v);
    if (userId) await getSupabase().from('profiles').update({ display_name: v || null }).eq('id', userId);
  }
  const reopen = (task) => patchTask(task.id, { status: 'open', completed_at: null });
  function archive(id) {
    if (view?.type === 'task' && view.id === id) closeView();
    const at = new Date().toISOString();
    const row = tasksRef.current.find((x) => x.id === id);
    if (row) setArchived((prev) => [{ ...row, archived_at: at }, ...(prev || []).filter((x) => x.id !== id)]);
    patchTask(id, { archived_at: at });
  }
  function restore(id) {
    // restoring reopens the task, as in the old app
    const patch = { archived_at: null, status: 'open', completed_at: null };
    const row = archived?.find((x) => x.id === id);
    setArchived((prev) => (prev ? prev.filter((x) => x.id !== id) : prev));
    if (row) setTasks((prev) => [{ ...row, ...patch }, ...prev.filter((x) => x.id !== id)]);
    patchTask(id, patch);
  }
  async function reallyDelete(id) {
    setConfirmDel(null);
    if (view?.type === 'task' && view.id === id) closeView();
    setArchived((prev) => (prev ? prev.filter((x) => x.id !== id) : prev));
    await patchTask(id, { deleted_at: new Date().toISOString() });
  }

  // ---- what the AI knows: it learns on its own only after the user accepts ----
  async function learn() {
    const key = `taskai.learned.${userId}`;
    const startedAt = Date.now();
    const res = await callAI({ action: 'learn', since: readLocal(key, null), lang });
    writeLocal(key, startedAt);
    const n = res?.added?.length || 0;
    showToast(n ? `${t.memLearnedN} ${n}` : t.memNothingNew);
    return n;
  }
  async function chooseMemory(mode) {
    setAskMemory(false);
    clearTimeout(prefsTimer.current);
    const next = { ...prefs, memoryMode: mode };
    setPrefs(next);
    writeLocal('taskai.prefs', next);
    if (!userId) return;
    const { error: err } = await getSupabase().from('profiles').update(prefsToProfile(next)).eq('id', userId);
    if (err) setError(err.message);
  }
  useEffect(() => {
    if (!profileReady || !ai?.hasKey || joinToken) return;
    if (!prefs.memoryMode) {
      setAskMemory(true);
      return;
    }
    if (prefs.memoryMode !== 'auto' || !navigator.onLine) return;
    const last = readLocal(`taskai.learned.${userId}`, 0);
    if (Date.now() - last < 6 * 3600000) return;
    // wait a little so a choice just made is saved before the server checks it
    const id = setTimeout(() => learn().catch(() => {}), 4000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileReady, ai?.hasKey, prefs.memoryMode, joinToken, userId]);

  // ---- task alerts on this device (while the app is open) ----
  async function setAlertsOn(on) {
    if (!on) {
      setAlerts('off');
      writeLocal('taskai.alerts', 'off');
      return;
    }
    if (typeof Notification === 'undefined') {
      setAlerts('blocked');
      return;
    }
    const perm = await Notification.requestPermission();
    const next = perm === 'granted' ? 'on' : perm === 'denied' ? 'blocked' : 'off';
    setAlerts(next);
    writeLocal('taskai.alerts', next);
  }
  useEffect(() => {
    if (alerts !== 'on') return undefined;
    const check = () => {
      const sent = readLocal('taskai.alerted', {});
      const nowMs = Date.now();
      let changed = false;
      for (const task of tasksRef.current) {
        if (task.status === 'done') continue;
        if (task.snoozed_until) {
          const at = Date.parse(task.snoozed_until);
          const rkey = `r:${task.id}:${task.snoozed_until}`;
          if (nowMs >= at && nowMs < at + 3600000 && !sent[rkey]) {
            sent[rkey] = nowMs;
            changed = true;
            navigator.serviceWorker?.ready
              .then((reg) => reg.showNotification(t.reminderTitle, { body: task.title, tag: rkey, icon: '/icons/icon-192.png' }))
              .catch(() => {});
          }
        }
        if (!task.due_at) continue;
        if (task.snoozed_until && Date.parse(task.snoozed_until) > nowMs) continue;
        const due = Date.parse(task.due_at);
        const key = `${task.id}:${task.due_at}`;
        if (nowMs >= due - prefs.remindMinutes * 60000 && nowMs < due + 3600000 && !sent[key]) {
          sent[key] = nowMs;
          changed = true;
          navigator.serviceWorker?.ready
            .then((reg) => reg.showNotification(t.reminderTitle, { body: `${task.title}\n${dueLabel(task.due_at, task.due_has_time, lang)}`, tag: key, icon: '/icons/icon-192.png' }))
            .catch(() => {});
        }
      }
      if (changed) {
        for (const k of Object.keys(sent)) if (nowMs - sent[k] > 14 * 86400000) delete sent[k];
        writeLocal('taskai.alerted', sent);
      }
    };
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [alerts, prefs.remindMinutes, lang, t.reminderTitle]);

  function setLanguage(next) {
    if (!isLang(next)) return;
    setLang(next);
    writeLocal('taskai.lang', next);
    if (userId) getSupabase().from('profiles').update({ locale: next }).eq('id', userId).then(() => {});
  }
  async function signOut() {
    setSettingsOpen(false);
    setView(null);
    await getSupabase().auth.signOut();
    setTasks([]);
  }

  // keep the chosen filter chip in view (for example Notes after saving a note)
  useEffect(() => {
    chipsRef.current?.querySelector('button.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [filter]);

  // ---- what the list shows ----
  const nowDate = new Date(now);
  const isSnoozed = (x) => x.snoozed_until && Date.parse(x.snoozed_until) > now;
  const isOverdue = (x) => isLate(x, now);
  const isToday = (x) => x.due_at && sameDay(new Date(x.due_at), nowDate);
  const sorters = {
    due: (a, b) => (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity) || Date.parse(b.created_at) - Date.parse(a.created_at),
    newest: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    oldest: (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
    title: (a, b) => a.title.localeCompare(b.title, lang),
  };
  const sortFn = sorters[prefs.sort] || sorters.due;
  const query = text.trim().toLowerCase();
  const notes = tasks.filter((x) => x.kind === 'note');
  const onlyTasks = tasks.filter((x) => x.kind !== 'note');
  const open = onlyTasks.filter((x) => x.status !== 'done');
  const done = onlyTasks.filter((x) => x.status === 'done');
  let shown;
  if (filter === 'done') shown = [...done].sort((a, b) => Date.parse(b.completed_at || b.created_at) - Date.parse(a.completed_at || a.created_at));
  else if (filter === 'archived') shown = archived || [];
  else if (filter === 'shared') shown = tasks.filter((x) => receivedIds.has(x.id) || sharingIds.has(x.id)).sort(sortFn);
  else if (filter === 'notes') shown = [...notes].sort((a, b) => Date.parse(b.updated_at || b.created_at) - Date.parse(a.updated_at || a.created_at));
  else {
    let base = open;
    if (filter === 'follow') base = open.filter((x) => x.follow && !receivedIds.has(x.id));
    else if (filter.startsWith('cat:')) base = [...open, ...notes].filter((x) => x.category === filter.slice(4));
    const order = filter === 'follow' ? sorters.due : sortFn;
    shown = [...base.filter((x) => !isSnoozed(x)).sort(order), ...base.filter(isSnoozed).sort(order)];
  }
  // searching looks through notes too
  if (query && (filter === 'all' || filter === 'inbox')) shown = [...shown, ...notes];
  if (query) shown = shown.filter((x) => x.title.toLowerCase().includes(query) || (x.category || '').toLowerCase().includes(query));
  const usedCategories = [...new Set(tasks.map((x) => x.category).filter(Boolean))];
  const categories = [...new Set([...usedCategories, ...DEFAULT_CATEGORIES])];
  const people = [...new Set(tasks.map((x) => x.assignee_name).filter(Boolean))];
  const overdueList = open.filter(isOverdue).sort(sorters.due);
  const todayList = open.filter((x) => isToday(x) && !isOverdue(x)).sort(sorters.due);
  const doneToday = done.filter((x) => x.completed_at && sameDay(new Date(x.completed_at), nowDate)).length;
  const followCount = open.filter((x) => x.follow && !receivedIds.has(x.id)).length;
  const fmtSnooze = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const fmtClock = new Intl.DateTimeFormat(localeOf(lang), { hour: '2-digit', minute: '2-digit' });
  const detailTask = view?.type === 'task' ? tasks.find((x) => x.id === view.id) || archived?.find((x) => x.id === view.id) : null;
  const dateTask = dateFor ? tasks.find((x) => x.id === dateFor) : null;
  const remindTask = remindFor ? tasks.find((x) => x.id === remindFor) : null;

  function rowProps(task) {
    const isDone = task.status === 'done';
    let dateLabel = '';
    let dateTone = '';
    if (!isDone && isSnoozed(task)) {
      dateLabel = (
        <span className="inline-ico">
          <Icon name="bell" size={14} /> {fmtSnooze.format(new Date(task.snoozed_until))}
        </span>
      );
      dateTone = 'snoozed';
    } else if (task.due_at) {
      dateLabel = dueLabel(task.due_at, task.due_has_time, lang);
      dateTone = isDone ? '' : isOverdue(task) ? 'late' : isToday(task) ? 'today' : '';
    }
    const subParts = [];
    if (task.status === 'in_progress') subParts.push(t.inProgress);
    if (task.steps_total > 0) subParts.push(`${task.steps_done}/${task.steps_total}`);
    if (task.assignee_name) subParts.push(task.assignee_name);
    if (task.preview && task.preview !== task.title) subParts.push(task.preview);
    const badges = (
      <>
        {task.recurrence && (
          <span title={repeatLabel(task.recurrence, lang)}>
            <Icon name="repeat" size={15} />
          </span>
        )}
        {task.status === 'inbox' && <span className="pill tiny">{t.inbox}</span>}
        {task.needs_answer && <span className="dot-badge">?</span>}
        {task.priority > 0 && !isDone && <span className={`prio-dot p${task.priority}`} />}
      </>
    );
    const isNote = task.kind === 'note';
    const received = receivedIds.has(task.id);
    let actions;
    if (received && (isDone || isNote))
      actions = [
        ...(isDone ? [{ key: 'reopen', label: t.reopen, tone: 'neutral', onClick: () => reopen(task) }] : []),
        { key: 'leave', label: t.leaveTask, tone: 'danger', onClick: () => leaveTask(task.id) },
      ];
    else if (task.archived_at)
      actions = [
        { key: 'restore', label: t.restore, tone: 'neutral', onClick: () => restore(task.id) },
        { key: 'delete', label: t.delete, tone: 'danger', onClick: () => setConfirmDel(task.id) },
      ];
    else if (isNote)
      actions = [
        { key: 'archive', label: t.archive, tone: 'calm', onClick: () => archive(task.id) },
        { key: 'delete', label: t.delete, tone: 'danger', onClick: () => setConfirmDel(task.id) },
      ];
    else if (isDone)
      actions = [
        { key: 'reopen', label: t.reopen, tone: 'neutral', onClick: () => reopen(task) },
        { key: 'archive', label: t.archive, tone: 'calm', onClick: () => archive(task.id) },
        { key: 'delete', label: t.delete, tone: 'danger', onClick: () => setConfirmDel(task.id) },
      ];
    else
      actions = [
        { key: 'done', label: t.done, tone: 'good', onClick: () => markDone(task) },
        { key: 'snooze', label: t.remind, tone: 'warn', onClick: () => setRemindFor(task.id) },
      ];
    return {
      task,
      uiDir,
      done: isDone || !!task.archived_at,
      selected: view?.type === 'task' && view.id === task.id,
      actions,
      dateLabel,
      dateTone,
      subtitle: subParts.join(' · '),
      badges,
      onOpen: () => openView({ type: 'task', id: task.id }),
      onDate: isNote ? null : () => setDateFor(task.id),
      note: isNote,
      tagLabel: task.category || (isNote ? t.note : ''),
      // the circle works like the tag: tap to see that tag's list, tap again to go back
      onTag: task.category ? () => setFilter(filter === `cat:${task.category}` ? 'all' : `cat:${task.category}`) : null,
      shared: received || sharingIds.has(task.id),
    };
  }

  function cardProps(task) {
    const r = rowProps(task);
    return { task, dateLabel: r.dateLabel, dateTone: r.dateTone, shared: r.shared, selected: r.selected, onOpen: r.onOpen, onDone: () => markDone(task), onDate: () => setDateFor(task.id), onRemind: () => setRemindFor(task.id) };
  }

  if (session === undefined) return <div className="splash" />;
  if (!session) return <Login t={t} lang={lang} onLang={setLanguage} invite={invite} />;

  const chips = [
    ['inbox', `${t.fHome}${overdueList.length + todayList.length ? ` ${overdueList.length + todayList.length}` : ''}`],
    ['all', t.all],
    ['follow', `${t.follow}${followCount ? ` ${followCount}` : ''}`],
    ['notes', t.notes],
    ...usedCategories.map((c) => [`cat:${c}`, c]),
    ...(receivedIds.size || sharingIds.size ? [['shared', t.fShared]] : []),
    ['done', t.fDone],
    ['archived', t.fArchived],
  ];

  let detail = null;
  if (view?.type === 'assistant')
    detail = (
      <AssistantChat
        t={t}
        lang={lang}
        ai={ai}
        pending={pending}
        onPendingUsed={() => setPending(null)}
        applyActions={applyChatActions}
        uploadFile={uploadFile}
        onOpenTask={(id) => setView({ type: 'task', id })}
        onOpenSettings={() => setSettingsOpen(true)}
        onBack={wide ? null : closeView}
        onLastMessage={setLastChat}
        onToast={showToast}
        onCreated={(id) => viewRef.current?.type === 'assistant' && setView({ type: 'task', id, fresh: true })}
      />
    );
  else if (detailTask)
    detail = (
      <TaskPage
        key={detailTask.id}
        t={t}
        lang={lang}
        task={detailTask}
        categories={categories}
        people={people}
        now={now}
        onClose={closeView}
        patchTask={patchTask}
        onOrganize={organizeWithAI}
        onDone={markDone}
        onArchive={archive}
        onRestore={restore}
        onDelete={(id) => setConfirmDel(id)}
        uploadFile={uploadFile}
        userId={userId}
        received={receivedIds.has(detailTask.id)}
        onLeave={leaveTask}
        onSharesChanged={loadShares}
        onSaveContact={(subject, fact) => setMemoryOpen({ subject, fact })}
        onToast={showToast}
        fresh={!!view.fresh}
        myName={displayName}
      />
    );

  return (
    <div className={`shell${view ? ' has-view' : ''}`}>
      <section className="list-pane">
        <header className="topbar">
          <div className="brand">
            <span className="logo-mark" aria-hidden="true">
              <LogoIcon />
            </span>
            <span className="brand-name wordmark">todo<span className="wm-co">Co</span></span>
          </div>
          <div className="topbar-actions">
            <button type="button" className="icon-top" aria-label={t.camera} title={t.camera} onClick={() => cameraRef.current?.click()}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 8h3l2-2.5h6L17 8h3v11H4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                <circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            </button>
            <button type="button" className="icon-top" aria-label={t.recordVoice} title={t.recordVoice} onClick={startVoice}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
                <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
            <button type="button" className="icon-top" aria-label={t.attach} title={t.attach} onClick={() => fileRef.current?.click()}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 4.5v15M4.5 12h15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
            <button type="button" className="icon-top" aria-label={t.settings} title={t.settings} onClick={() => setSettingsOpen(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                <circle cx="12" cy="19" r="1.8" fill="currentColor" />
              </svg>
            </button>
          </div>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) attachFromHome(f, 'photo'); }} />
          <input ref={fileRef} type="file" accept="image/*,application/pdf,text/plain,.txt,.md,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) attachFromHome(f, 'screenshot'); }} />
        </header>

        <form
          className="searchbar"
          onSubmit={(e) => {
            e.preventDefault();
            addAsTask();
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="search-icon">
            <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            value={text}
            dir={textDir(text) === 'auto' ? undefined : textDir(text)}
            onChange={(e) => setText(e.target.value)}
            placeholder={t.addPlaceholder}
            aria-label={t.addPlaceholder}
            enterKeyHint="send"
          />
          {text && (
            <button type="button" className="icon-btn" aria-label={t.cancel} onClick={() => setText('')}>
              ×
            </button>
          )}
          <button type="submit" className="search-send" aria-label={t.addTask} disabled={!text.trim()}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </form>
        {text.trim() && (
          <div className="capture-choices">
            <button type="button" className="choice primary-soft" onClick={addAsTask}>
              <Icon name="check" size={20} strokeWidth={2.2} /> {t.addTask}
              {ai?.hasKey && <small>{t.aiOrganizes}</small>}
            </button>
            <button type="button" className="choice" onClick={addAsNote}>
              <Icon name="note" size={20} /> {t.addNote}
              <small>{t.keepAsWritten}</small>
            </button>
          </div>
        )}

        {!online && <p className="banner">{t.offline}</p>}
        {error && (
          <button type="button" className="banner error" onClick={() => setError('')}>
            {error}
          </button>
        )}

        <nav className="chips" aria-label={t.menu} ref={chipsRef}>
          {chips.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`${filter === key ? 'on' : ''}${key === 'notes' ? ' chip-notes' : ''}`}
              dir={textDir(label)}
              onClick={() => setFilter(key)}
            >
              {key === 'notes' && <Icon name="note" size={15} />}
              {key === 'follow' && <Icon name="follow" size={15} />}
              {key.startsWith('cat:') && <span className="chip-dot" style={{ '--tag': tagColor(label) }} />}
              {label}
            </button>
          ))}
        </nav>

        {filter === 'inbox' && !query && (
          <Home t={t} lang={lang} name={displayName} now={now} overdue={overdueList} today={todayList} doneToday={doneToday} cardProps={cardProps} onAll={() => setFilter('all')} onAssistant={() => openView({ type: 'assistant' })} />
        )}
        {filter === 'follow' && !query && (
          <>
            <p className="tab-intro">{t.followIntro}</p>
            <ul className="tcards">
              {shown.map((task, i) => (
                <TaskCard key={task.id} t={t} index={i} {...cardProps(task)} />
              ))}
            </ul>
          </>
        )}

        <ul className="wa-list">
          {!query && filter === 'all' && (
            <li className={`wa-row pinned${view?.type === 'assistant' ? ' selected' : ''}`}>
              <button type="button" className="wa-front as-button" onClick={() => openView({ type: 'assistant' })}>
                <span className="row-tag">
                  <span className="avatar ai" aria-hidden="true">
                    <Icon name="sparkle" size={22} />
                  </span>
                </span>
                <span className="wa-main">
                  <span className="wa-line">
                    <span className="wa-title">{t.assistant}</span>
                    <span className="wa-date">{lastChat ? fmtClock.format(new Date(lastChat.created_at)) : ''}</span>
                  </span>
                  <span className="wa-line">
                    <span className="wa-sub" dir={textDir(lastChat?.content || t.assistantSub)}>
                      {lastChat?.content || t.assistantSub}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          )}
          {(query || !['inbox', 'follow'].includes(filter)) && shown.map((task) => <TaskRow key={task.id} {...rowProps(task)} />)}
        </ul>
        {shown.length === 0 && (query || filter !== 'inbox') && (
          <p className="empty">
            {query ? t.noMatch : filter === 'done' ? t.emptyDone : filter === 'archived' ? t.emptyArchived : filter === 'notes' ? t.emptyNotes : filter === 'follow' ? t.emptyFollow : filter === 'all' ? t.empty : t.emptyFilter}
          </p>
        )}
        {filter === 'all' && open.length > 0 && open.length < 4 && <p className="hint">{t.swipeHint}</p>}

        {(filter !== 'inbox' || query) && (
          <button type="button" className="fab" aria-label={t.assistant} onClick={() => openView({ type: 'assistant' })}>
          <Icon name="sparkle" size={26} />
        </button>
        )}
        {toast && <div className="toast">{toast}</div>}
      </section>

      <section className="detail-pane">
        {detail || (
          <div className="empty-detail wallpaper">
            <span className="logo-mark large" aria-hidden="true">
              <LogoIcon />
            </span>
            <p>{t.emptyDetail}</p>
          </div>
        )}
      </section>

      {dateTask && (
        <DateSheet
          t={t}
          task={dateTask}
          onClose={() => setDateFor(null)}
          onSave={(patch) => {
            patchTask(dateTask.id, patch);
            setDateFor(null);
          }}
        />
      )}

      {remindTask && (
        <RemindSheet
          t={t}
          lang={lang}
          current={isSnoozed(remindTask) ? remindTask.snoozed_until : null}
          onClose={() => setRemindFor(null)}
          onPick={(iso) => {
            patchTask(remindTask.id, { snoozed_until: iso });
            setRemindFor(null);
          }}
          onClear={() => {
            patchTask(remindTask.id, { snoozed_until: null });
            setRemindFor(null);
          }}
        />
      )}

      {memoryOpen && <MemorySheet t={t} initial={typeof memoryOpen === 'object' ? memoryOpen : null} auto={prefs.memoryMode === 'auto' && !!ai?.hasKey} onLearn={learn} onClose={() => setMemoryOpen(false)} />}

      {justDone && !celebrate && (
        <Sheet onClose={() => setJustDone(null)}>
          <p className="sheet-title">{t.whatNow}</p>
          <button type="button" className="sheet-btn" onClick={() => { archive(justDone); setJustDone(null); }}>
            {t.archive}
          </button>
          <button type="button" className="sheet-btn danger" onClick={() => { reallyDelete(justDone); setJustDone(null); }}>
            {t.delete}
          </button>
          <button type="button" className="sheet-btn quiet" onClick={() => setJustDone(null)}>
            {t.keepIt}
          </button>
        </Sheet>
      )}

      {confirmDel && (
        <Sheet onClose={() => setConfirmDel(null)}>
          <p className="sheet-title">{t.confirmDelete}</p>
          <p className="sheet-sub">{t.confirmDeleteBody}</p>
          <button type="button" className="sheet-btn danger strong" onClick={() => reallyDelete(confirmDel)}>
            {t.delete}
          </button>
          <button type="button" className="sheet-btn quiet" onClick={() => setConfirmDel(null)}>
            {t.cancel}
          </button>
        </Sheet>
      )}

      {settingsOpen && (
        <SettingsSheet
          t={t}
          lang={lang}
          prefs={prefs}
          onPrefs={updatePrefs}
          onTryCelebration={() => setCelebrate(true)}
          alerts={alerts}
          onAlerts={setAlertsOn}
          ai={ai}
          onAIChange={updateAi}
          onLang={setLanguage}
          displayName={displayName}
          onName={saveDisplayName}
          onSignOut={signOut}
          onAskMemory={() => setAskMemory(true)}
          onOpenMemory={() => {
            setSettingsOpen(false);
            setMemoryOpen(true);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {askMemory && (
        <Sheet onClose={() => chooseMemory(prefs.memoryMode || 'manual')}>
          <p className="sheet-title inline-ico">
            <Icon name="brain" size={22} /> {t.memAskTitle}
          </p>
          <p className="sheet-sub">{t.memAskBody}</p>
          <button type="button" className="primary wide" onClick={() => chooseMemory('auto')}>
            {t.memAccept}
          </button>
          <button type="button" className="sheet-btn" onClick={() => chooseMemory('manual')}>
            {t.memDecline}
          </button>
          <p className="muted-small sheet-sub">{t.memAskNote}</p>
        </Sheet>
      )}

      {celebrate && <Celebration effect={prefs.celebration} direction={prefs.direction} onEnd={endCelebrate} />}
    </div>
  );
}
