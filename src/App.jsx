import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Calendar,
  MapPin,
  Clock,
  Check,
  X,
  Lock,
  Unlock,
  Plus,
  Trash2,
  Edit3,
  Copy,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  Search,
  Award,
  BarChart2,
  Download,
  Undo2,
  Ban,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

// --- SUPABASE CLIENT ---
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase =
  supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

// --- SEED DATA (Used only if Supabase tables are completely empty on first launch) ---
const INITIAL_PLAYER_NAMES = [
  'Angela',
  'Annabel',
  'Ardhra',
  'Asshida',
  'Danielle',
  'Elizabeth',
  'Elysia',
  'Eshaa',
  'Farah',
  'Gyuna',
  'Iffah',
  'Jade',
  'Janelle Ng',
  'Lucy',
  'Mika',
  'Natasha',
  'Park Claire',
  'Rosa',
  'Shayla',
  'Siew Yin',
  'Tessa',
  'Venya',
];

const INITIAL_LOCATIONS = ['NTU Main Field', 'NTU MFP1', 'NTU MPF2', 'NUS', 'RP'];

const ADMIN_PASSWORD = 'ntuws';

// --- HELPER FUNCTIONS ---
const getTodaySG = () => {
  const now = new Date();
  const sgTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Singapore' }));
  const y = sgTime.getFullYear();
  const m = String(sgTime.getMonth() + 1).padStart(2, '0');
  const d = String(sgTime.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDisplayDate = (isoDate) => {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[dateObj.getDay()]}, ${d} ${months[m - 1]} ${y}`;
};

const formatShortDate = (isoDate) => {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y.slice(2)}`;
};

const formatTime12h = (time24) => {
  if (!time24) return '';
  const [hStr, mStr] = time24.split(':');
  let h = parseInt(hStr, 10);
  const ampm = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
};

const makeId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

const copyTextSafe = (text) => {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
  } catch (err) {
    console.error('Copy failed', err);
  }
  document.body.removeChild(textarea);
};

// Check if an attendance record has all compulsory fields to count as confirmed
const isRecordConfirmed = (rec) => {
  if (!rec || !rec.status) return false;
  if (rec.status === 'Late') return Boolean(rec.eta && rec.eta.trim());
  if (rec.status === 'No') return Boolean(rec.reason && rec.reason.trim());
  return true; // 'Going' and 'Injured' do not require compulsory text
};

export default function App() {
  // --- NAVIGATION & AUTH STATE ---
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'update' | 'admin'
  const [isAdmin, setIsAdmin] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [adminSubTab, setAdminSubTab] = useState('sessions'); // 'sessions' | 'seasons' | 'stats'

  // --- LIVE DATABASE STATE ---
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [dbError, setDbError] = useState('');

  const [players, setPlayers] = useState([]); // [{ id, name }]
  const [seasons, setSeasons] = useState([]); // [{ id, name, startDate, endDate, playerIds }]
  const [sessions, setSessions] = useState([]); // [{ id, seasonId, date, time, location, type, hidden, cancelled, cancelReason }]
  const [attendance, setAttendance] = useState({}); // { [sessionId]: { [playerId]: { status, reason, eta, bibWash } } }
  const [savedLocations, setSavedLocations] = useState(INITIAL_LOCATIONS);

  // --- TEAM OVERVIEW FILTERS ---
  const [selectedSeasonId, setSelectedSeasonId] = useState('');
  const [isBibCardMinimized, setIsBibCardMinimized] = useState(false);
  const [yearFilter, setYearFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [expandedSessionIds, setExpandedSessionIds] = useState({});
  const [copiedSessionId, setCopiedSessionId] = useState(null);

  // --- UPDATE ATTENDANCE STATE ---
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [playerSearchQuery, setPlayerSearchQuery] = useState('');
  const [showPlayerDropdown, setShowPlayerDropdown] = useState(false);
  const [bibLookupDate, setBibLookupDate] = useState('');
  const [savedToast, setSavedToast] = useState('');
  // Local unconfirmed drafts when user picks 'Late' or 'No' before typing ETA/Reason
  const [draftInputs, setDraftInputs] = useState({}); // { [`${sessionId}_${playerId}`]: { status, eta, reason } }

  // --- ADMIN: SESSIONS STATE ---
  const [showAddSessionForm, setShowAddSessionForm] = useState(false);
  const [showBulkAddForm, setShowBulkAddForm] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState(null);
  const [sessionForm, setSessionForm] = useState({
    seasonId: '',
    date: getTodaySG(),
    time: '19:30',
    location: 'NTU Main Field',
    type: 'Training',
    cancelled: false,
    cancelReason: '',
  });
  const [showLocationSuggestions, setShowLocationSuggestions] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    seasonId: '',
    startDate: '2026-08-01',
    endDate: '2026-11-30',
    daysOfWeek: [2, 4], // Tue, Thu
    time: '19:30',
    location: 'NTU Main Field',
    type: 'Training',
  });
  const [lastAddedSessionIds, setLastAddedSessionIds] = useState([]);
  const [selectedSessionIdsForDelete, setSelectedSessionIdsForDelete] = useState([]);
  const [confirmDeleteSingleId, setConfirmDeleteSingleId] = useState(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // --- ADMIN: SEASONS & ROSTER STATE ---
  const [showNewSeasonForm, setShowNewSeasonForm] = useState(false);
  const [newSeasonForm, setNewSeasonForm] = useState({
    name: '',
    startDate: '',
    endDate: '',
    copyFromSeasonId: '',
  });
  const [editingSeasonId, setEditingSeasonId] = useState('');
  const [newPlayerNameInput, setNewPlayerNameInput] = useState('');
  const [editingPlayerId, setEditingPlayerId] = useState(null);
  const [editingPlayerNameVal, setEditingPlayerNameVal] = useState('');
  const [seasonToDelete, setSeasonToDelete] = useState(null);

  // --- ADMIN: PLAYER STATS STATE ---
  const [statsSeasonId, setStatsSeasonId] = useState('');
  const [statsPlayerFilter, setStatsPlayerFilter] = useState('');
  const [selectedStatsPlayerIds, setSelectedStatsPlayerIds] = useState([]);

  const dropdownRef = useRef(null);

  // --- INITIAL DATA FETCH & REALTIME SUBSCRIPTION ---
  const fetchAllData = async (isBackground = false) => {
    if (!supabase) {
      setDbError('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in your .env file.');
      setLoading(false);
      return;
    }
    if (!isBackground) setLoading(true);
    try {
      const [playersRes, seasonsRes, sessionsRes, attendanceRes, locsRes] = await Promise.all([
        supabase.from('players').select('*'),
        supabase.from('seasons').select('*'),
        supabase.from('sessions').select('*'),
        supabase.from('attendance').select('*'),
        supabase.from('saved_locations').select('*'),
      ]);

      if (playersRes.error) throw playersRes.error;
      if (seasonsRes.error) throw seasonsRes.error;
      if (sessionsRes.error) throw sessionsRes.error;
      if (attendanceRes.error) throw attendanceRes.error;

      let loadedPlayers = playersRes.data || [];
      let loadedSeasons = (seasonsRes.data || []).map((s) => ({
        id: s.id,
        name: s.name,
        startDate: s.start_date,
        endDate: s.end_date,
        playerIds: Array.isArray(s.player_ids) ? s.player_ids : [],
      }));

      // First-time auto-seed if database is completely blank
      if (loadedPlayers.length === 0 && loadedSeasons.length === 0) {
        const seededPlayers = INITIAL_PLAYER_NAMES.map((name, i) => ({
          id: `p_${i + 1}`,
          name,
        }));
        const allIds = seededPlayers.map((p) => p.id);
        const seededSeasons = [
          {
            id: 'season_26_27',
            name: 'AY26/27',
            start_date: '2026-06-01',
            end_date: '2027-05-31',
            player_ids: allIds,
          },
          {
            id: 'season_27_28',
            name: 'AY27/28',
            start_date: '2027-06-01',
            end_date: '2028-05-31',
            player_ids: allIds,
          },
        ];

        await supabase.from('players').insert(seededPlayers);
        await supabase.from('seasons').insert(seededSeasons);

        loadedPlayers = seededPlayers;
        loadedSeasons = seededSeasons.map((s) => ({
          id: s.id,
          name: s.name,
          startDate: s.start_date,
          endDate: s.end_date,
          playerIds: s.player_ids,
        }));
      }

      const loadedSessions = (sessionsRes.data || []).map((sess) => ({
        id: sess.id,
        seasonId: sess.season_id,
        date: sess.date,
        time: sess.time,
        location: sess.location,
        type: sess.type,
        hidden: Boolean(sess.hidden),
        cancelled: Boolean(sess.cancelled),
        cancelReason: sess.cancel_reason || '',
      }));

      const attMap = {};
      (attendanceRes.data || []).forEach((row) => {
        if (!attMap[row.session_id]) attMap[row.session_id] = {};
        attMap[row.session_id][row.player_id] = {
          status: row.status || '',
          reason: row.reason || '',
          eta: row.eta || '',
          bibWash: Boolean(row.bib_wash),
        };
      });

      const loadedLocations =
        locsRes.data && locsRes.data.length > 0
          ? locsRes.data.map((l) => l.name)
          : INITIAL_LOCATIONS;

      setPlayers(loadedPlayers);
      setSeasons(loadedSeasons);
      setSessions(loadedSessions);
      setAttendance(attMap);
      setSavedLocations(loadedLocations);
      setDbError('');
    } catch (err) {
      console.error('Supabase fetch error:', err);
      setDbError(err.message || 'Failed to connect to Supabase.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();

    if (!supabase) return;
    const channel = supabase
      .channel('ntuws-live-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, () => {
        fetchAllData(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions' }, () => {
        fetchAllData(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'seasons' }, () => {
        fetchAllData(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, () => {
        fetchAllData(true);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // --- SORTED PLAYERS & DEFAULT SELECTIONS ---
  const sortedPlayers = useMemo(() => {
    return [...players].sort((a, b) => a.name.localeCompare(b.name));
  }, [players]);

  const sortedSeasons = useMemo(() => {
    return [...seasons].sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [seasons]);

  // Seasons that have at least 1 visible (non-hidden) session
  const overviewVisibleSeasons = useMemo(() => {
    return sortedSeasons.filter((season) =>
      sessions.some((s) => s.seasonId === season.id && !s.hidden)
    );
  }, [sortedSeasons, sessions]);

  useEffect(() => {
    if (
      overviewVisibleSeasons.length > 0 &&
      !overviewVisibleSeasons.some((s) => s.id === selectedSeasonId)
    ) {
      setSelectedSeasonId(overviewVisibleSeasons[0].id);
    }
  }, [overviewVisibleSeasons, selectedSeasonId]);

  useEffect(() => {
    if (sortedSeasons.length > 0) {
      if (!editingSeasonId || !sortedSeasons.some((s) => s.id === editingSeasonId)) {
        setEditingSeasonId(sortedSeasons[0].id);
      }
      if (!statsSeasonId || !sortedSeasons.some((s) => s.id === statsSeasonId)) {
        setStatsSeasonId(sortedSeasons[0].id);
      }
      if (!sessionForm.seasonId) {
        setSessionForm((prev) => ({ ...prev, seasonId: sortedSeasons[0].id }));
      }
      if (!bulkForm.seasonId) {
        setBulkForm((prev) => ({ ...prev, seasonId: sortedSeasons[0].id }));
      }
    }
  }, [sortedSeasons]);

  // Close player dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowPlayerDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Clear incomplete drafts whenever switching tabs or switching selected player
  useEffect(() => {
    setDraftInputs({});
  }, [activeTab, selectedPlayerId]);

  // --- ORPHAN CLEANUP HELPER ---
  const cleanupOrphansInDb = async (updatedSeasons, currentPlayers, currentSessions) => {
    const activePlayerIds = new Set(updatedSeasons.flatMap((s) => s.playerIds));
    const orphanPlayerIds = currentPlayers
      .filter((p) => !activePlayerIds.has(p.id))
      .map((p) => p.id);

    const orphanSessionIds = currentSessions
      .filter((sess) => {
        const season = updatedSeasons.find((s) => s.id === sess.seasonId);
        if (!season) return true;
        return sess.date < season.startDate || sess.date > season.endDate;
      })
      .map((sess) => sess.id);

    if (orphanPlayerIds.length > 0) {
      await supabase.from('players').delete().in('id', orphanPlayerIds);
    }
    if (orphanSessionIds.length > 0) {
      await supabase.from('sessions').delete().in('id', orphanSessionIds);
    }
  };

  // --- TEAM OVERVIEW COMPUTATIONS ---
  const activeOverviewSeason = useMemo(
    () => overviewVisibleSeasons.find((s) => s.id === selectedSeasonId) || null,
    [overviewVisibleSeasons, selectedSeasonId]
  );

  const seasonPlayersForOverview = useMemo(() => {
    if (!activeOverviewSeason) return [];
    const idSet = new Set(activeOverviewSeason.playerIds);
    return sortedPlayers.filter((p) => idSet.has(p.id));
  }, [activeOverviewSeason, sortedPlayers]);

  const seasonSessionsForOverview = useMemo(() => {
    if (!activeOverviewSeason) return [];
    return sessions
      .filter((s) => s.seasonId === activeOverviewSeason.id && !s.hidden)
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  }, [sessions, activeOverviewSeason]);

  const availableYears = useMemo(() => {
    const yrs = new Set(seasonSessionsForOverview.map((s) => s.date.slice(0, 4)));
    return Array.from(yrs).sort();
  }, [seasonSessionsForOverview]);

  const visibleSessionSummaries = useMemo(() => {
    return seasonSessionsForOverview
      .filter((s) => (yearFilter === 'ALL' ? true : s.date.startsWith(yearFilter)))
      .filter((s) => (monthFilter === 'ALL' ? true : s.date.slice(5, 7) === monthFilter))
      .filter((s) => (typeFilter === 'ALL' ? true : s.type === typeFilter))
      .map((sess) => {
        const sessAtt = attendance[sess.id] || {};
        const confirmed = [];
        const notReplied = [];
        const notComing = [];
        let goingCount = 0;
        let lateCount = 0;
        let injuredCount = 0;
        let noCount = 0;

        seasonPlayersForOverview.forEach((p) => {
          const rec = sessAtt[p.id];
          const confirmedStatus = isRecordConfirmed(rec) ? rec.status : '';
          if (confirmedStatus === 'Going') {
            goingCount++;
            confirmed.push(p.name);
          } else if (confirmedStatus === 'Late') {
            lateCount++;
            confirmed.push(`${p.name} (ETA ${rec.eta.trim()})`);
          } else if (confirmedStatus === 'Injured') {
            injuredCount++;
            notComing.push(rec.reason?.trim() ? `${p.name} (${rec.reason.trim()})` : `${p.name} (Injured)`);
          } else if (confirmedStatus === 'No') {
            noCount++;
            notComing.push(`${p.name} (${rec.reason.trim()})`);
          } else {
            notReplied.push(p.name);
          }
        });

        return {
          ...sess,
          confirmed,
          notReplied,
          notComing,
          goingCount,
          lateCount,
          injuredCount,
          noCount,
          pendingCount: notReplied.length,
        };
      });
  }, [
    seasonSessionsForOverview,
    yearFilter,
    monthFilter,
    typeFilter,
    attendance,
    seasonPlayersForOverview,
  ]);

  // Bib Washing Leaderboard for Active Overview Season
  const bibLeaderboard = useMemo(() => {
    if (!activeOverviewSeason) return [];
    const counts = {};
    seasonPlayersForOverview.forEach((p) => {
      counts[p.id] = 0;
    });

    sessions
      .filter((s) => s.seasonId === activeOverviewSeason.id && !s.cancelled)
      .forEach((sess) => {
        const sessAtt = attendance[sess.id] || {};
        Object.entries(sessAtt).forEach(([pid, rec]) => {
          if (rec?.bibWash && counts[pid] !== undefined) {
            counts[pid] += 1;
          }
        });
      });

    return seasonPlayersForOverview
      .map((p) => ({
        ...p,
        count: counts[p.id] || 0,
      }))
      .sort((a, b) => a.count - b.count || a.name.localeCompare(b.name));
  }, [activeOverviewSeason, seasonPlayersForOverview, sessions, attendance]);

  // --- COPY SESSION ATTENDANCE ---
  const handleCopyAttendance = (summary) => {
    const header = `${formatDisplayDate(summary.date)} • ${formatTime12h(summary.time)} (${summary.type} @ ${summary.location})`;
    if (summary.cancelled) {
      const msg = `${header}\nCANCELLED${summary.cancelReason ? ` (${summary.cancelReason})` : ''}`;
      copyTextSafe(msg);
      setCopiedSessionId(summary.id);
      setTimeout(() => setCopiedSessionId(null), 2000);
      return;
    }

    const lines = [
      header,
      `Confirmed (${summary.confirmed.length}): ${summary.confirmed.length ? summary.confirmed.join(', ') : '-'}`,
      `Not replied (${summary.notReplied.length}): ${summary.notReplied.length ? summary.notReplied.join(', ') : '-'}`,
      `Not coming (${summary.notComing.length}): ${summary.notComing.length ? summary.notComing.join(', ') : '-'}`,
    ];
    copyTextSafe(lines.join('\n'));
    setCopiedSessionId(summary.id);
    setTimeout(() => setCopiedSessionId(null), 2000);
  };

  // --- UPDATE ATTENDANCE HANDLERS ---
  const filteredDropdownPlayers = useMemo(() => {
    const q = playerSearchQuery.trim().toLowerCase();
    if (!q) return sortedPlayers;
    return sortedPlayers.filter((p) => p.name.toLowerCase().includes(q));
  }, [sortedPlayers, playerSearchQuery]);

  const selectedPlayerObj = useMemo(
    () => sortedPlayers.find((p) => p.id === selectedPlayerId) || null,
    [sortedPlayers, selectedPlayerId]
  );

  // Seasons that include the selected player
  const playerSeasonIds = useMemo(() => {
    if (!selectedPlayerId) return new Set();
    return new Set(
      seasons.filter((s) => s.playerIds.includes(selectedPlayerId)).map((s) => s.id)
    );
  }, [seasons, selectedPlayerId]);

  const playerUpcomingSessions = useMemo(() => {
    if (!selectedPlayerId) return [];
    const today = getTodaySG();
    return sessions
      .filter(
        (s) =>
          !s.hidden &&
          s.date >= today &&
          playerSeasonIds.has(s.seasonId)
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  }, [sessions, selectedPlayerId, playerSeasonIds]);

  const bibLookupMatchedSessions = useMemo(() => {
    if (!selectedPlayerId || !bibLookupDate) return [];
    return sessions
      .filter(
        (s) =>
          s.date === bibLookupDate &&
          !s.cancelled &&
          playerSeasonIds.has(s.seasonId)
      )
      .sort((a, b) => a.time.localeCompare(b.time));
  }, [sessions, selectedPlayerId, bibLookupDate, playerSeasonIds]);

  const persistAttendanceToDb = async (sessionId, playerId, recordToSave) => {
    setAttendance((prev) => ({
      ...prev,
      [sessionId]: {
        ...(prev[sessionId] || {}),
        [playerId]: recordToSave,
      },
    }));

    setSyncing(true);
    const { error } = await supabase.from('attendance').upsert(
      {
        session_id: sessionId,
        player_id: playerId,
        status: recordToSave.status,
        reason: recordToSave.reason,
        eta: recordToSave.eta,
        bib_wash: recordToSave.bibWash,
      },
      { onConflict: 'session_id,player_id' }
    );
    setSyncing(false);

    if (error) {
      console.error('Failed to save attendance:', error);
      setSavedToast('Error saving—check connection');
    } else {
      setSavedToast('Saved');
    }
    setTimeout(() => setSavedToast(''), 1600);
  };

  // Handles status, ETA, reason, and bibWash with compulsory ETA/Reason validation
  const handlePlayerAttendanceChange = async (sessionId, playerId, patch) => {
    const draftKey = `${sessionId}_${playerId}`;
    const savedRec = attendance[sessionId]?.[playerId] || {
      status: '',
      reason: '',
      eta: '',
      bibWash: false,
    };
    const currentDraft = draftInputs[draftKey];
    const base = {
      ...savedRec,
      ...(currentDraft || {}),
    };
    const next = { ...base, ...patch };

    // Bib wash toggles can always save immediately without altering attendance confirmation
    if ('bibWash' in patch && Object.keys(patch).length === 1) {
      await persistAttendanceToDb(sessionId, playerId, {
        ...savedRec,
        bibWash: patch.bibWash,
      });
      return;
    }

    // Check if compulsory fields are satisfied
    if (next.status === 'Late' && !next.eta?.trim()) {
      // Hold in unconfirmed draft; clear any previous confirmed status in DB so attendance isn't counted
      setDraftInputs((prev) => ({
        ...prev,
        [draftKey]: { status: 'Late', eta: next.eta || '', reason: '' },
      }));
      if (savedRec.status) {
        await persistAttendanceToDb(sessionId, playerId, {
          status: '',
          eta: '',
          reason: '',
          bibWash: savedRec.bibWash,
        });
      }
      return;
    }

    if (next.status === 'No' && !next.reason?.trim()) {
      // Hold in unconfirmed draft; clear any previous confirmed status in DB so attendance isn't counted
      setDraftInputs((prev) => ({
        ...prev,
        [draftKey]: { status: 'No', eta: '', reason: next.reason || '' },
      }));
      if (savedRec.status) {
        await persistAttendanceToDb(sessionId, playerId, {
          status: '',
          eta: '',
          reason: '',
          bibWash: savedRec.bibWash,
        });
      }
      return;
    }

    // All compulsory fields satisfied (or status cleared / Going / Injured) -> clear draft & save
    setDraftInputs((prev) => {
      const copy = { ...prev };
      delete copy[draftKey];
      return copy;
    });

    await persistAttendanceToDb(sessionId, playerId, {
      status: next.status || '',
      eta: next.status === 'Late' ? (next.eta || '').trim() : '',
      reason: next.status === 'No' || next.status === 'Injured' ? (next.reason || '').trim() : '',
      bibWash: savedRec.bibWash,
    });
  };

  // --- ADMIN AUTH ---
  const handleAdminUnlock = (e) => {
    e.preventDefault();
    if (passwordInput === ADMIN_PASSWORD) {
      setIsAdmin(true);
      setShowAdminModal(false);
      setPasswordInput('');
      setPasswordError('');
      setActiveTab('admin');
    } else {
      setPasswordError('Incorrect admin password');
    }
  };

  // --- ADMIN: LOCATION SUGGESTIONS ---
  const ensureLocationSaved = async (locName) => {
    const trimmed = locName.trim();
    if (!trimmed) return;
    if (!savedLocations.some((l) => l.toLowerCase() === trimmed.toLowerCase())) {
      const next = [...savedLocations, trimmed];
      setSavedLocations(next);
      await supabase.from('saved_locations').upsert({ name: trimmed });
    }
  };

  const handleRemoveLocationSuggestion = async (locName) => {
    setSavedLocations((prev) => prev.filter((l) => l !== locName));
    await supabase.from('saved_locations').delete().eq('name', locName);
  };

  // --- ADMIN: SESSION CRUD ---
  const sortedAdminSessions = useMemo(() => {
    return [...sessions].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  }, [sessions]);

  const handleSaveSession = async (e) => {
    e.preventDefault();
    const targetSeason = seasons.find((s) => s.id === sessionForm.seasonId);
    if (!targetSeason) {
      alert('Please select a valid season.');
      return;
    }
    if (sessionForm.date < targetSeason.startDate || sessionForm.date > targetSeason.endDate) {
      alert(
        `Date must fall within ${targetSeason.name} (${targetSeason.startDate} to ${targetSeason.endDate}).`
      );
      return;
    }

    await ensureLocationSaved(sessionForm.location);

    if (editingSessionId) {
      const updated = {
        id: editingSessionId,
        seasonId: sessionForm.seasonId,
        date: sessionForm.date,
        time: sessionForm.time,
        location: sessionForm.location.trim(),
        type: sessionForm.type,
        hidden: sessions.find((s) => s.id === editingSessionId)?.hidden || false,
        cancelled: sessionForm.cancelled,
        cancelReason: sessionForm.cancelled ? sessionForm.cancelReason.trim() : '',
      };
      setSessions((prev) => prev.map((s) => (s.id === editingSessionId ? updated : s)));
      await supabase
        .from('sessions')
        .update({
          season_id: updated.seasonId,
          date: updated.date,
          time: updated.time,
          location: updated.location,
          type: updated.type,
          cancelled: updated.cancelled,
          cancel_reason: updated.cancelReason,
        })
        .eq('id', editingSessionId);

      setEditingSessionId(null);
      setShowAddSessionForm(false);
    } else {
      const newId = makeId('sess');
      const newSess = {
        id: newId,
        seasonId: sessionForm.seasonId,
        date: sessionForm.date,
        time: sessionForm.time,
        location: sessionForm.location.trim(),
        type: sessionForm.type,
        hidden: false,
        cancelled: sessionForm.cancelled,
        cancelReason: sessionForm.cancelled ? sessionForm.cancelReason.trim() : '',
      };
      setSessions((prev) => [...prev, newSess]);
      setLastAddedSessionIds([newId]);
      await supabase.from('sessions').insert({
        id: newSess.id,
        season_id: newSess.seasonId,
        date: newSess.date,
        time: newSess.time,
        location: newSess.location,
        type: newSess.type,
        hidden: false,
        cancelled: newSess.cancelled,
        cancel_reason: newSess.cancelReason,
      });
      setShowAddSessionForm(false);
    }
  };

  const handleBulkAddSessions = async (e) => {
    e.preventDefault();
    const targetSeason = seasons.find((s) => s.id === bulkForm.seasonId);
    if (!targetSeason) return;
    if (bulkForm.daysOfWeek.length === 0) {
      alert('Select at least one day of the week.');
      return;
    }

    const start = bulkForm.startDate < targetSeason.startDate ? targetSeason.startDate : bulkForm.startDate;
    const end = bulkForm.endDate > targetSeason.endDate ? targetSeason.endDate : bulkForm.endDate;
    if (start > end) {
      alert(`Date range must overlap with ${targetSeason.name} (${targetSeason.startDate} to ${targetSeason.endDate}).`);
      return;
    }

    await ensureLocationSaved(bulkForm.location);

    const created = [];
    const [sy, sm, sd] = start.split('-').map(Number);
    const [ey, em, ed] = end.split('-').map(Number);
    const cur = new Date(sy, sm - 1, sd);
    const endObj = new Date(ey, em - 1, ed);

    while (cur <= endObj) {
      if (bulkForm.daysOfWeek.includes(cur.getDay())) {
        const y = cur.getFullYear();
        const m = String(cur.getMonth() + 1).padStart(2, '0');
        const d = String(cur.getDate()).padStart(2, '0');
        created.push({
          id: makeId('sess'),
          seasonId: bulkForm.seasonId,
          date: `${y}-${m}-${d}`,
          time: bulkForm.time,
          location: bulkForm.location.trim(),
          type: bulkForm.type,
          hidden: false,
          cancelled: false,
          cancelReason: '',
        });
      }
      cur.setDate(cur.getDate() + 1);
    }

    if (created.length === 0) {
      alert('No matching dates found in that range.');
      return;
    }

    setSessions((prev) => [...prev, ...created]);
    setLastAddedSessionIds(created.map((c) => c.id));
    setShowBulkAddForm(false);

    await supabase.from('sessions').insert(
      created.map((c) => ({
        id: c.id,
        season_id: c.seasonId,
        date: c.date,
        time: c.time,
        location: c.location,
        type: c.type,
        hidden: false,
        cancelled: false,
        cancel_reason: '',
      }))
    );
  };

  const handleUndoLastAdd = async () => {
    if (lastAddedSessionIds.length === 0) return;
    const toRemove = [...lastAddedSessionIds];
    setSessions((prev) => prev.filter((s) => !toRemove.includes(s.id)));
    setLastAddedSessionIds([]);
    await supabase.from('sessions').delete().in('id', toRemove);
  };

  const handleToggleSessionHidden = async (sess) => {
    const nextHidden = !sess.hidden;
    setSessions((prev) =>
      prev.map((s) => (s.id === sess.id ? { ...s, hidden: nextHidden } : s))
    );
    await supabase.from('sessions').update({ hidden: nextHidden }).eq('id', sess.id);
  };

  const handleToggleSessionCancelled = async (sess) => {
    const nextCancelled = !sess.cancelled;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sess.id
          ? { ...s, cancelled: nextCancelled, cancelReason: nextCancelled ? s.cancelReason : '' }
          : s
      )
    );
    await supabase
      .from('sessions')
      .update({
        cancelled: nextCancelled,
        cancel_reason: nextCancelled ? sess.cancelReason : '',
      })
      .eq('id', sess.id);
  };

  const handleDeleteSingleSession = async (id) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    setSelectedSessionIdsForDelete((prev) => prev.filter((x) => x !== id));
    setConfirmDeleteSingleId(null);
    await supabase.from('sessions').delete().eq('id', id);
  };

  const handleBulkDeleteSessions = async () => {
    if (selectedSessionIdsForDelete.length === 0) return;
    const ids = [...selectedSessionIdsForDelete];
    setSessions((prev) => prev.filter((s) => !ids.includes(s.id)));
    setSelectedSessionIdsForDelete([]);
    setConfirmBulkDelete(false);
    await supabase.from('sessions').delete().in('id', ids);
  };

  const handleBulkHidePast = async () => {
    const today = getTodaySG();
    const pastIds = sessions.filter((s) => s.date < today && !s.hidden).map((s) => s.id);
    if (pastIds.length === 0) return;
    setSessions((prev) =>
      prev.map((s) => (pastIds.includes(s.id) ? { ...s, hidden: true } : s))
    );
    await supabase.from('sessions').update({ hidden: true }).in('id', pastIds);
  };

  const handleShowAllSessions = async () => {
    const hiddenIds = sessions.filter((s) => s.hidden).map((s) => s.id);
    if (hiddenIds.length === 0) return;
    setSessions((prev) => prev.map((s) => ({ ...s, hidden: false })));
    await supabase.from('sessions').update({ hidden: false }).in('id', hiddenIds);
  };

  // --- ADMIN: SEASONS & ROSTERS ---
  const activeEditingSeason = useMemo(
    () => sortedSeasons.find((s) => s.id === editingSeasonId) || null,
    [sortedSeasons, editingSeasonId]
  );

  const handleCreateSeason = async (e) => {
    e.preventDefault();
    if (!newSeasonForm.name.trim() || !newSeasonForm.startDate || !newSeasonForm.endDate) return;
    const copiedPlayers = newSeasonForm.copyFromSeasonId
      ? seasons.find((s) => s.id === newSeasonForm.copyFromSeasonId)?.playerIds || []
      : [];

    const created = {
      id: makeId('season'),
      name: newSeasonForm.name.trim(),
      startDate: newSeasonForm.startDate,
      endDate: newSeasonForm.endDate,
      playerIds: [...copiedPlayers],
    };

    setSeasons((prev) => [...prev, created]);
    setEditingSeasonId(created.id);
    setShowNewSeasonForm(false);
    setNewSeasonForm({ name: '', startDate: '', endDate: '', copyFromSeasonId: '' });

    await supabase.from('seasons').insert({
      id: created.id,
      name: created.name,
      start_date: created.startDate,
      end_date: created.endDate,
      player_ids: created.playerIds,
    });
  };

  const handleUpdateSeasonDates = async (seasonId, field, value) => {
    const updatedSeasons = seasons.map((s) =>
      s.id === seasonId ? { ...s, [field]: value } : s
    );
    const target = updatedSeasons.find((s) => s.id === seasonId);
    setSeasons(updatedSeasons);

    const validSessions = sessions.filter((sess) => {
      if (sess.seasonId !== seasonId) return true;
      return sess.date >= target.startDate && sess.date <= target.endDate;
    });
    setSessions(validSessions);

    await supabase
      .from('seasons')
      .update({
        start_date: target.startDate,
        end_date: target.endDate,
      })
      .eq('id', seasonId);

    await cleanupOrphansInDb(updatedSeasons, players, sessions);
  };

  const handleDeleteSeasonConfirm = async () => {
    if (!seasonToDelete) return;
    const delId = seasonToDelete.id;
    const remainingSeasons = seasons.filter((s) => s.id !== delId);
    const activePlayerIds = new Set(remainingSeasons.flatMap((s) => s.playerIds));
    const remainingPlayers = players.filter((p) => activePlayerIds.has(p.id));
    const remainingSessions = sessions.filter((s) => s.seasonId !== delId);

    setSeasons(remainingSeasons);
    setPlayers(remainingPlayers);
    setSessions(remainingSessions);
    setSeasonToDelete(null);

    await supabase.from('seasons').delete().eq('id', delId);
    await cleanupOrphansInDb(remainingSeasons, players, remainingSessions);
  };

  const handleAddPlayerToSeason = async (e) => {
    e.preventDefault();
    if (!activeEditingSeason || !newPlayerNameInput.trim()) return;
    const nameTrimmed = newPlayerNameInput.trim();

    let playerObj = players.find((p) => p.name.toLowerCase() === nameTrimmed.toLowerCase());
    let nextPlayers = [...players];

    if (!playerObj) {
      playerObj = { id: makeId('p'), name: nameTrimmed };
      nextPlayers.push(playerObj);
      setPlayers(nextPlayers);
      await supabase.from('players').insert(playerObj);
    }

    if (!activeEditingSeason.playerIds.includes(playerObj.id)) {
      const nextPlayerIds = [...activeEditingSeason.playerIds, playerObj.id];
      setSeasons((prev) =>
        prev.map((s) =>
          s.id === activeEditingSeason.id ? { ...s, playerIds: nextPlayerIds } : s
        )
      );
      await supabase
        .from('seasons')
        .update({ player_ids: nextPlayerIds })
        .eq('id', activeEditingSeason.id);
    }
    setNewPlayerNameInput('');
  };

  const handleRemovePlayerFromSeason = async (playerId) => {
    if (!activeEditingSeason) return;
    const nextPlayerIds = activeEditingSeason.playerIds.filter((id) => id !== playerId);
    const updatedSeasons = seasons.map((s) =>
      s.id === activeEditingSeason.id ? { ...s, playerIds: nextPlayerIds } : s
    );
    const stillInAnySeason = updatedSeasons.some((s) => s.playerIds.includes(playerId));

    setSeasons(updatedSeasons);
    if (!stillInAnySeason) {
      setPlayers((prev) => prev.filter((p) => p.id !== playerId));
    }

    await supabase
      .from('seasons')
      .update({ player_ids: nextPlayerIds })
      .eq('id', activeEditingSeason.id);

    if (!stillInAnySeason) {
      await supabase.from('players').delete().eq('id', playerId);
    }
  };

  const handleSaveEditedPlayerName = async (playerId) => {
    const trimmed = editingPlayerNameVal.trim();
    if (!trimmed) {
      setEditingPlayerId(null);
      return;
    }
    setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, name: trimmed } : p)));
    setEditingPlayerId(null);
    await supabase.from('players').update({ name: trimmed }).eq('id', playerId);
  };

  // --- ADMIN: PLAYER STATS & EXCEL EXPORTS ---
  const activeStatsSeason = useMemo(
    () => sortedSeasons.find((s) => s.id === statsSeasonId) || null,
    [sortedSeasons, statsSeasonId]
  );

  const statsSeasonPlayers = useMemo(() => {
    if (!activeStatsSeason) return [];
    const idSet = new Set(activeStatsSeason.playerIds);
    return sortedPlayers.filter((p) => idSet.has(p.id));
  }, [activeStatsSeason, sortedPlayers]);

  useEffect(() => {
    setSelectedStatsPlayerIds(statsSeasonPlayers.map((p) => p.id));
  }, [statsSeasonId, statsSeasonPlayers.length]);

  const statsSeasonSessions = useMemo(() => {
    if (!activeStatsSeason) return [];
    return sessions
      .filter((s) => s.seasonId === activeStatsSeason.id)
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  }, [sessions, activeStatsSeason]);

  const playerStatsRows = useMemo(() => {
    const nonCancelledSessions = statsSeasonSessions.filter((s) => !s.cancelled);
    const totalActive = nonCancelledSessions.length;

    return statsSeasonPlayers
      .filter((p) => selectedStatsPlayerIds.includes(p.id))
      .filter((p) =>
        statsPlayerFilter.trim()
          ? p.name.toLowerCase().includes(statsPlayerFilter.trim().toLowerCase())
          : true
      )
      .map((p) => {
        let going = 0;
        let late = 0;
        let injured = 0;
        let no = 0;
        let pending = 0;
        let bibCount = 0;

        nonCancelledSessions.forEach((sess) => {
          const rec = attendance[sess.id]?.[p.id];
          if (rec?.bibWash) bibCount++;
          const st = isRecordConfirmed(rec) ? rec.status : '';
          if (st === 'Going') going++;
          else if (st === 'Late') late++;
          else if (st === 'Injured') injured++;
          else if (st === 'No') no++;
          else pending++;
        });

        const attended = going + late;
        const rate = totalActive > 0 ? Math.round((attended / totalActive) * 100) : 0;

        return {
          ...p,
          going,
          late,
          injured,
          no,
          pending,
          attended,
          totalActive,
          rate,
          bibCount,
        };
      });
  }, [
    statsSeasonPlayers,
    statsSeasonSessions,
    selectedStatsPlayerIds,
    statsPlayerFilter,
    attendance,
  ]);

  const downloadCsvFile = (filename, rows) => {
    const csvContent = rows
      .map((row) =>
        row
          .map((cell) => {
            const str = String(cell ?? '');
            if (str.includes(',') || str.includes('"') || str.includes('\n')) {
              return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
          })
          .join(',')
      )
      .join('\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportPlayerStatsCsv = () => {
    if (!activeStatsSeason) return;
    const nonCancelledSessions = statsSeasonSessions.filter((s) => !s.cancelled);
    const dateHeaders = nonCancelledSessions.map(
      (s) => `${formatShortDate(s.date)} (${s.type[0]})`
    );

    const header = [
      'Player Name',
      'Attendance %',
      'Attended',
      'Going',
      'Late',
      'Injured',
      'No',
      'Pending',
      'Bib Washes',
      ...dateHeaders,
    ];

    const dataRows = playerStatsRows.map((row) => {
      const perSessionCodes = nonCancelledSessions.map((sess) => {
        const rec = attendance[sess.id]?.[row.id];
        const st = isRecordConfirmed(rec) ? rec.status : '';
        if (st === 'Going') return 'Y';
        if (st === 'Late') return 'L';
        if (st === 'Injured') return 'I';
        if (st === 'No') return 'N';
        return '';
      });

      return [
        row.name,
        `${row.rate}%`,
        row.attended,
        row.going,
        row.late,
        row.injured,
        row.no,
        row.pending,
        row.bibCount,
        ...perSessionCodes,
      ];
    });

    downloadCsvFile(
      `NTUWS_${activeStatsSeason.name.replace('/', '-')}_Player_Stats.csv`,
      [header, ...dataRows]
    );
  };

  const handleExportCoachClaimCsv = () => {
    if (!activeStatsSeason) return;
    const claimSessions = statsSeasonSessions.filter((s) => !s.cancelled);

    const row1 = ['', '', '', '', '', '', 'Total', 'Rate per', ''];
    const row2 = ['', '', 'Class/', '', 'Time', '', 'no. of', 'hour/session', 'Amount'];
    const row3 = ['S/N', 'Subject', 'Course', 'Date *', 'From', 'To', 'hours', '$', '$'];

    let totalAmount = 0;

    const dataRows = claimSessions.map((sess, idx) => {
      const isComp = sess.type === 'Competition';
      const fromTime = isComp ? '6:45 pm' : '7:15 pm';
      const toTime = '9:45 pm';
      const hours = isComp ? 3 : 2.5;
      const rate = 60;
      const amount = hours * rate;
      totalAmount += amount;

      return [
        idx + 1,
        'Football',
        'Women',
        formatShortDate(sess.date),
        fromTime,
        toTime,
        hours,
        `$${rate.toFixed(2)}`,
        `$${amount.toFixed(2)}`,
      ];
    });

    const formattedTotal = `$${totalAmount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

    const totalRow = ['', '', '', '', '', '', 'Total for the month:   S$', '', formattedTotal];

    downloadCsvFile(
      `NTUWS_${activeStatsSeason.name.replace('/', '-')}_Coach_Claim.csv`,
      [row1, row2, row3, ...dataRows, totalRow]
    );
  };

  // --- LOADING / ERROR SCREEN ---
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-600">
        <RefreshCw className="w-7 h-7 text-teal-600 animate-spin mb-3" />
        <p className="text-sm font-medium">Loading NTUWS Attendance...</p>
      </div>
    );
  }

  if (dbError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-2 text-rose-600 font-semibold mb-2">
            <AlertTriangle className="w-5 h-5" />
            Database Connection Issue
          </div>
          <p className="text-sm text-slate-600 mb-4">{dbError}</p>
          <button
            onClick={() => fetchAllData()}
            className="w-full py-2.5 bg-teal-600 text-white text-sm font-medium rounded-xl hover:bg-teal-700"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-16">
      {/* HEADER */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold tracking-tight text-slate-900">NTUWS</h1>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
              Attendance
            </span>
            {syncing && (
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <RefreshCw className="w-3 h-3 animate-spin" /> Syncing
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {savedToast && (
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {savedToast}
              </span>
            )}
            {isAdmin ? (
              <button
                onClick={() => {
                  setIsAdmin(false);
                  if (activeTab === 'admin') setActiveTab('overview');
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
              >
                <Unlock className="w-3.5 h-3.5" />
                Lock
              </button>
            ) : (
              <button
                onClick={() => {
                  setShowAdminModal(true);
                  setPasswordError('');
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200"
              >
                <Lock className="w-3.5 h-3.5" />
                Admin
              </button>
            )}
          </div>
        </div>

        {/* MAIN TABS */}
        <div className="max-w-3xl mx-auto px-4 flex gap-1 border-t border-slate-100">
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
              activeTab === 'overview'
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Team Overview
          </button>
          <button
            onClick={() => setActiveTab('update')}
            className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
              activeTab === 'update'
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Update Attendance
          </button>
          {isAdmin && (
            <button
              onClick={() => setActiveTab('admin')}
              className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'admin'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              Admin
            </button>
          )}
        </div>
      </header>

      {/* MAIN CONTENT CONTAINER */}
      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        {/* =================================================================== */}
        {/* TAB 1: TEAM OVERVIEW                                                */}
        {/* =================================================================== */}
        {activeTab === 'overview' && (
          <>
            {/* Season Selector above Bib Washing */}
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                Season
              </span>
              {overviewVisibleSeasons.length === 0 ? (
                <span className="text-xs text-slate-400">No active sessions published</span>
              ) : (
                <select
                  value={selectedSeasonId}
                  onChange={(e) => {
                    setSelectedSeasonId(e.target.value);
                    setYearFilter('ALL');
                    setMonthFilter('ALL');
                  }}
                  className="text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {overviewVisibleSeasons.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Bib Washing Summary Card (Collapsible) */}
            {activeOverviewSeason && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <button
                  type="button"
                  onClick={() => setIsBibCardMinimized((prev) => !prev)}
                  className="w-full flex items-center justify-between text-left"
                >
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-teal-600" />
                    <h2 className="text-sm font-bold text-slate-800">Bib Washing Rotation</h2>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700">
                    {isBibCardMinimized ? (
                      <>
                        Show <ChevronDown className="w-4 h-4" />
                      </>
                    ) : (
                      <>
                        Minimize <ChevronUp className="w-4 h-4" />
                      </>
                    )}
                  </span>
                </button>

                {!isBibCardMinimized && (
                  <div className="flex flex-wrap gap-1.5 mt-3 pt-2.5 border-t border-slate-100">
                    {bibLeaderboard.map((p) => (
                      <span
                        key={p.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                          p.count === 0
                            ? 'bg-amber-50/70 text-amber-900 border-amber-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        <span>{p.name}</span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[11px] font-bold ${
                            p.count === 0
                              ? 'bg-amber-200/80 text-amber-900'
                              : 'bg-teal-100 text-teal-800'
                          }`}
                        >
                          {p.count}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Schedule Filters */}
            {activeOverviewSeason && (
              <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-wrap items-center gap-2">
                <select
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700"
                >
                  <option value="ALL">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>

                <select
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700"
                >
                  <option value="ALL">All Months</option>
                  {[
                    ['01', 'Jan'],
                    ['02', 'Feb'],
                    ['03', 'Mar'],
                    ['04', 'Apr'],
                    ['05', 'May'],
                    ['06', 'Jun'],
                    ['07', 'Jul'],
                    ['08', 'Aug'],
                    ['09', 'Sep'],
                    ['10', 'Oct'],
                    ['11', 'Nov'],
                    ['12', 'Dec'],
                  ].map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>

                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700"
                >
                  <option value="ALL">All Types</option>
                  <option value="Training">Training</option>
                  <option value="Friendly">Friendly</option>
                  <option value="Competition">Competition</option>
                </select>
              </div>
            )}

            {/* Session Cards */}
            {visibleSessionSummaries.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No visible sessions match your filters.
              </div>
            ) : (
              <div className="space-y-3">
                {visibleSessionSummaries.map((summary) => {
                  const isExpanded = !!expandedSessionIds[summary.id];
                  const bibWashers = seasonPlayersForOverview
                    .filter((p) => attendance[summary.id]?.[p.id]?.bibWash)
                    .map((p) => p.name);

                  return (
                    <div
                      key={summary.id}
                      className={`bg-white rounded-2xl border p-4 shadow-sm transition-all ${
                        summary.cancelled ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-slate-900">
                              {formatDisplayDate(summary.date)}
                            </h3>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                summary.type === 'Competition'
                                  ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                  : summary.type === 'Friendly'
                                  ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                  : 'bg-teal-50 text-teal-700 border border-teal-200'
                              }`}
                            >
                              {summary.type}
                            </span>
                            {summary.cancelled && (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                                Cancelled{summary.cancelReason ? `: ${summary.cancelReason}` : ''}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {formatTime12h(summary.time)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" />
                              {summary.location}
                            </span>
                            {bibWashers.length > 0 && !summary.cancelled && (
                              <span className="inline-flex items-center gap-1 text-teal-700 font-medium">
                                <Award className="w-3.5 h-3.5" />
                                Bibs: {bibWashers.join(', ')}
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          onClick={() => handleCopyAttendance(summary)}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                        >
                          {copiedSessionId === summary.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>

                      {!summary.cancelled && (
                        <>
                          {/* Headcount Badges */}
                          <div className="flex flex-wrap items-center gap-1.5 mt-3">
                            <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Going: {summary.goingCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              Late: {summary.lateCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                              Injured: {summary.injuredCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                              No: {summary.noCount}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-600">
                              Pending: {summary.pendingCount}
                            </span>
                          </div>

                          {/* Expand/Collapse Names */}
                          <button
                            onClick={() =>
                              setExpandedSessionIds((prev) => ({
                                ...prev,
                                [summary.id]: !prev[summary.id],
                              }))
                            }
                            className="mt-3 w-full flex items-center justify-between pt-2.5 border-t border-slate-100 text-xs font-semibold text-teal-700 hover:text-teal-800"
                          >
                            <span>{isExpanded ? 'Hide player list' : 'View player list'}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>

                          {isExpanded && (
                            <div className="mt-2.5 pt-2.5 border-t border-slate-100 space-y-2 text-xs">
                              <div>
                                <span className="font-bold text-emerald-700">
                                  Confirmed ({summary.confirmed.length}):{' '}
                                </span>
                                <span className="text-slate-700">
                                  {summary.confirmed.length ? summary.confirmed.join(', ') : '-'}
                                </span>
                              </div>
                              <div>
                                <span className="font-bold text-slate-600">
                                  Not replied ({summary.notReplied.length}):{' '}
                                </span>
                                <span className="text-slate-500">
                                  {summary.notReplied.length ? summary.notReplied.join(', ') : '-'}
                                </span>
                              </div>
                              <div>
                                <span className="font-bold text-rose-700">
                                  Not coming ({summary.notComing.length}):{' '}
                                </span>
                                <span className="text-slate-700">
                                  {summary.notComing.length ? summary.notComing.join(', ') : '-'}
                                </span>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* =================================================================== */}
        {/* TAB 2: UPDATE ATTENDANCE                                            */}
        {/* =================================================================== */}
        {activeTab === 'update' && (
          <>
            {/* Step 1: Select Player */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                1. Select Your Name
              </label>

              <div className="relative" ref={dropdownRef}>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={playerSearchQuery}
                    onFocus={() => setShowPlayerDropdown(true)}
                    onChange={(e) => {
                      setPlayerSearchQuery(e.target.value);
                      setShowPlayerDropdown(true);
                    }}
                    placeholder="Type or tap to pick your name..."
                    className="w-full pl-9 pr-8 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  {playerSearchQuery && (
                    <button
                      onClick={() => {
                        setPlayerSearchQuery('');
                        setSelectedPlayerId('');
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {showPlayerDropdown && (
                  <div className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100">
                    {filteredDropdownPlayers.length === 0 ? (
                      <div className="p-3 text-xs text-slate-400 text-center">No matching name</div>
                    ) : (
                      filteredDropdownPlayers.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedPlayerId(p.id);
                            setPlayerSearchQuery(p.name);
                            setShowPlayerDropdown(false);
                          }}
                          className={`w-full text-left px-3.5 py-2.5 text-sm flex items-center justify-between hover:bg-teal-50 ${
                            selectedPlayerId === p.id
                              ? 'bg-teal-50/80 font-semibold text-teal-800'
                              : 'text-slate-700'
                          }`}
                        >
                          <span>{p.name}</span>
                          {selectedPlayerId === p.id && <Check className="w-4 h-4 text-teal-600" />}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Quick-select pills */}
              <div className="flex flex-wrap gap-1.5 mt-3">
                {sortedPlayers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPlayerId(p.id);
                      setPlayerSearchQuery(p.name);
                      setShowPlayerDropdown(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                      selectedPlayerId === p.id
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </section>

            {/* Step 2: Bib Washing Date Lookup + Upcoming Attendance */}
            {selectedPlayerObj && (
              <>
                {/* Search Any Date for Bib Washing */}
                <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                        Update Bib Washing by Date
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Search any past or hidden session date to mark/unmark bib washing
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={bibLookupDate}
                        onChange={(e) => setBibLookupDate(e.target.value)}
                        className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700"
                      />
                      {bibLookupDate && (
                        <button
                          onClick={() => setBibLookupDate('')}
                          className="text-xs text-slate-400 hover:text-slate-600"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {bibLookupDate && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                      {bibLookupMatchedSessions.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          No session found on {formatDisplayDate(bibLookupDate)} in your season.
                        </p>
                      ) : (
                        bibLookupMatchedSessions.map((sess) => {
                          const rec = attendance[sess.id]?.[selectedPlayerObj.id] || {};
                          return (
                            <div
                              key={sess.id}
                              className="flex items-center justify-between gap-2 bg-slate-50 rounded-xl p-2.5 border border-slate-200"
                            >
                              <div className="text-xs">
                                <span className="font-semibold text-slate-800">
                                  {formatDisplayDate(sess.date)}
                                </span>{' '}
                                <span className="text-slate-500">
                                  • {formatTime12h(sess.time)} ({sess.type} @ {sess.location})
                                </span>
                              </div>
                              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(rec.bibWash)}
                                  onChange={(e) =>
                                    handlePlayerAttendanceChange(sess.id, selectedPlayerObj.id, {
                                      bibWash: e.target.checked,
                                    })
                                  }
                                  className="rounded text-teal-600 focus:ring-teal-500"
                                />
                                Washed Bibs
                              </label>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </section>

                {/* Upcoming Sessions for Selected Player */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Upcoming Sessions for {selectedPlayerObj.name}
                    </h2>
                    <span className="text-xs text-slate-400">
                      {playerUpcomingSessions.length} upcoming
                    </span>
                  </div>

                  {playerUpcomingSessions.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                      No upcoming sessions scheduled for your season.
                    </div>
                  ) : (
                    playerUpcomingSessions.map((sess) => {
                      const draftKey = `${sess.id}_${selectedPlayerObj.id}`;
                      const savedRec = attendance[sess.id]?.[selectedPlayerObj.id] || {
                        status: '',
                        reason: '',
                        eta: '',
                        bibWash: false,
                      };
                      const draft = draftInputs[draftKey];
                      const activeStatus = draft ? draft.status : savedRec.status;
                      const activeEta = draft ? draft.eta : savedRec.eta;
                      const activeReason = draft ? draft.reason : savedRec.reason;
                      const isIncompleteDraft = Boolean(draft);

                      // Card border stays neutral if unconfirmed/pending or missing required ETA/reason
                      let cardBorderClass = 'border-slate-200 bg-white';
                      if (sess.cancelled) {
                        cardBorderClass = 'border-rose-200 bg-rose-50/20';
                      } else if (!isIncompleteDraft && savedRec.status === 'Going') {
                        cardBorderClass = 'border-emerald-300 bg-white';
                      } else if (!isIncompleteDraft && savedRec.status === 'Late') {
                        cardBorderClass = 'border-amber-300 bg-white';
                      } else if (!isIncompleteDraft && savedRec.status === 'Injured') {
                        cardBorderClass = 'border-orange-300 bg-white';
                      } else if (!isIncompleteDraft && savedRec.status === 'No') {
                        cardBorderClass = 'border-rose-300 bg-white';
                      }

                      return (
                        <div
                          key={sess.id}
                          className={`rounded-2xl border p-4 shadow-sm transition-colors ${cardBorderClass}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-bold text-slate-900">
                                  {formatDisplayDate(sess.date)}
                                </h3>
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                  {sess.type}
                                </span>
                                {sess.cancelled && (
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                                    Cancelled
                                  </span>
                                )}
                                {isIncompleteDraft && (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-300">
                                    Not confirmed yet
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {formatTime12h(sess.time)} • {sess.location}
                              </p>
                            </div>

                            {!sess.cancelled && (
                              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(savedRec.bibWash)}
                                  onChange={(e) =>
                                    handlePlayerAttendanceChange(sess.id, selectedPlayerObj.id, {
                                      bibWash: e.target.checked,
                                    })
                                  }
                                  className="rounded text-teal-600 focus:ring-teal-500"
                                />
                                Bib Wash
                              </label>
                            )}
                          </div>

                          {sess.cancelled ? (
                            <p className="text-xs text-rose-700 font-medium">
                              Session cancelled{sess.cancelReason ? `: ${sess.cancelReason}` : '.'}
                            </p>
                          ) : (
                            <>
                              {/* 4 Status Buttons */}
                              <div className="grid grid-cols-4 gap-2">
                                {[
                                  {
                                    label: 'Going',
                                    active: 'bg-emerald-600 text-white border-emerald-600',
                                    idle: 'bg-emerald-50/60 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
                                  },
                                  {
                                    label: 'Late',
                                    active: 'bg-amber-500 text-white border-amber-500',
                                    idle: 'bg-amber-50/60 text-amber-800 border-amber-200 hover:bg-amber-100',
                                  },
                                  {
                                    label: 'Injured',
                                    active: 'bg-orange-600 text-white border-orange-600',
                                    idle: 'bg-orange-50/60 text-orange-800 border-orange-200 hover:bg-orange-100',
                                  },
                                  {
                                    label: 'No',
                                    active: 'bg-rose-600 text-white border-rose-600',
                                    idle: 'bg-rose-50/60 text-rose-800 border-rose-200 hover:bg-rose-100',
                                  },
                                ].map((btn) => {
                                  const isSelected = activeStatus === btn.label;
                                  return (
                                    <button
                                      key={btn.label}
                                      type="button"
                                      onClick={() =>
                                        handlePlayerAttendanceChange(
                                          sess.id,
                                          selectedPlayerObj.id,
                                          { status: isSelected ? '' : btn.label }
                                        )
                                      }
                                      className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                                        isSelected ? btn.active : btn.idle
                                      }`}
                                    >
                                      {btn.label}
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Conditional Follow-up Inputs */}
                              {activeStatus === 'Late' && (
                                <div className="mt-3">
                                  <label className="block text-[11px] font-semibold text-amber-800 mb-1">
                                    Estimated Arrival Time (ETA){' '}
                                    <span className="text-rose-600 font-bold">*</span>
                                  </label>
                                  <input
                                    type="text"
                                    value={activeEta || ''}
                                    onChange={(e) =>
                                      handlePlayerAttendanceChange(
                                        sess.id,
                                        selectedPlayerObj.id,
                                        { status: 'Late', eta: e.target.value }
                                      )
                                    }
                                    placeholder="e.g. 8pm"
                                    className="w-full text-xs bg-amber-50/40 border border-amber-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400"
                                  />
                                  {!activeEta?.trim() && (
                                    <p className="text-[11px] text-slate-500 mt-1">
                                      Enter ETA above to confirm your attendance.
                                    </p>
                                  )}
                                </div>
                              )}

                              {activeStatus === 'Injured' && (
                                <div className="mt-3">
                                  <label className="block text-[11px] font-semibold text-orange-800 mb-1">
                                    Injury note
                                  </label>
                                  <input
                                    type="text"
                                    value={activeReason || ''}
                                    onChange={(e) =>
                                      handlePlayerAttendanceChange(
                                        sess.id,
                                        selectedPlayerObj.id,
                                        { status: 'Injured', reason: e.target.value }
                                      )
                                    }
                                    placeholder="e.g. Ankle recovery / rehab"
                                    className="w-full text-xs bg-orange-50/40 border border-orange-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-orange-400"
                                  />
                                </div>
                              )}

                              {activeStatus === 'No' && (
                                <div className="mt-3">
                                  <label className="block text-[11px] font-semibold text-rose-800 mb-1">
                                    Reason for absence{' '}
                                    <span className="text-rose-600 font-bold">*</span>
                                  </label>
                                  <input
                                    type="text"
                                    value={activeReason || ''}
                                    onChange={(e) =>
                                      handlePlayerAttendanceChange(
                                        sess.id,
                                        selectedPlayerObj.id,
                                        { status: 'No', reason: e.target.value }
                                      )
                                    }
                                    placeholder="e.g. Exam"
                                    className="w-full text-xs bg-rose-50/40 border border-rose-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-rose-400"
                                  />
                                  {!activeReason?.trim() && (
                                    <p className="text-[11px] text-slate-500 mt-1">
                                      Enter a reason above to confirm your response.
                                    </p>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </section>
              </>
            )}
          </>
        )}

        {/* =================================================================== */}
        {/* TAB 3: ADMIN CONTROLS                                               */}
        {/* =================================================================== */}
        {activeTab === 'admin' && isAdmin && (
          <div className="space-y-4">
            {/* Sub-navigation */}
            <div className="bg-white rounded-2xl border border-slate-200 p-1.5 grid grid-cols-3 gap-1 shadow-sm">
              {[
                { id: 'sessions', label: 'Sessions' },
                { id: 'seasons', label: 'Seasons & Roster' },
                { id: 'stats', label: 'Stats & Export' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setAdminSubTab(tab.id)}
                  className={`py-2 rounded-xl text-xs font-bold transition-colors ${
                    adminSubTab === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* --------------------------------------------------------------- */}
            {/* ADMIN SUBTAB A: SESSIONS                                        */}
            {/* --------------------------------------------------------------- */}
            {adminSubTab === 'sessions' && (
              <div className="space-y-4">
                {/* Action Bar */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => {
                        setEditingSessionId(null);
                        setSessionForm({
                          seasonId: sortedSeasons[0]?.id || '',
                          date: getTodaySG(),
                          time: '19:30',
                          location: 'NTU Main Field',
                          type: 'Training',
                          cancelled: false,
                          cancelReason: '',
                        });
                        setShowAddSessionForm((v) => !v);
                        setShowBulkAddForm(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-teal-600 text-white hover:bg-teal-700"
                    >
                      <Plus className="w-4 h-4" />
                      Add Session
                    </button>

                    <button
                      onClick={() => {
                        setShowBulkAddForm((v) => !v);
                        setShowAddSessionForm(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 text-white hover:bg-slate-900"
                    >
                      <Calendar className="w-4 h-4" />
                      Bulk Add
                    </button>

                    {lastAddedSessionIds.length > 0 && (
                      <button
                        onClick={handleUndoLastAdd}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        Undo Add ({lastAddedSessionIds.length})
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleBulkHidePast}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                    >
                      Hide Past
                    </button>
                    <button
                      onClick={handleShowAllSessions}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                    >
                      Show All
                    </button>
                  </div>
                </div>

                {/* Add / Edit Single Session Form */}
                {showAddSessionForm && (
                  <form
                    onSubmit={handleSaveSession}
                    className="bg-white rounded-2xl border border-teal-200 p-4 shadow-sm space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-800">
                        {editingSessionId ? 'Edit Session' : 'New Session'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddSessionForm(false);
                          setEditingSessionId(null);
                        }}
                        className="text-xs text-slate-500 hover:text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Season
                        </label>
                        <select
                          value={sessionForm.seasonId}
                          onChange={(e) =>
                            setSessionForm({ ...sessionForm, seasonId: e.target.value })
                          }
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        >
                          {sortedSeasons.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Date
                        </label>
                        <input
                          type="date"
                          required
                          value={sessionForm.date}
                          onChange={(e) =>
                            setSessionForm({ ...sessionForm, date: e.target.value })
                          }
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Time
                        </label>
                        <input
                          type="time"
                          required
                          value={sessionForm.time}
                          onChange={(e) =>
                            setSessionForm({ ...sessionForm, time: e.target.value })
                          }
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Session Type
                        </label>
                        <select
                          value={sessionForm.type}
                          onChange={(e) =>
                            setSessionForm({ ...sessionForm, type: e.target.value })
                          }
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        >
                          <option value="Training">Training</option>
                          <option value="Friendly">Friendly</option>
                          <option value="Competition">Competition</option>
                        </select>
                      </div>
                    </div>

                    {/* Location with Saved Suggestions */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Location
                      </label>
                      <input
                        type="text"
                        required
                        value={sessionForm.location}
                        onFocus={() => setShowLocationSuggestions(true)}
                        onChange={(e) => {
                          setSessionForm({ ...sessionForm, location: e.target.value });
                          setShowLocationSuggestions(true);
                        }}
                        placeholder="e.g. NTU Main Field"
                        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                      />
                      {showLocationSuggestions && savedLocations.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {savedLocations.map((loc) => (
                            <span
                              key={loc}
                              className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-lg text-xs text-slate-700 overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setSessionForm({ ...sessionForm, location: loc })
                                }
                                className="px-2.5 py-1 hover:bg-slate-200"
                              >
                                {loc}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveLocationSuggestion(loc)}
                                className="px-1.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                title="Remove saved location"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Cancelled Toggle */}
                    <div className="pt-1 space-y-2">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-rose-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sessionForm.cancelled}
                          onChange={(e) =>
                            setSessionForm({ ...sessionForm, cancelled: e.target.checked })
                          }
                          className="rounded text-rose-600"
                        />
                        Mark session as Cancelled (excluded from attendance % & coach claim)
                      </label>
                      {sessionForm.cancelled && (
                        <input
                          type="text"
                          value={sessionForm.cancelReason}
                          onChange={(e) =>
                            setSessionForm({ ...sessionForm, cancelReason: e.target.value })
                          }
                          placeholder="Reason (e.g. Lightning warning)"
                          className="w-full text-xs bg-rose-50/40 border border-rose-200 rounded-xl px-3 py-2"
                        />
                      )}
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 bg-teal-600 text-white text-xs font-bold rounded-xl hover:bg-teal-700"
                    >
                      {editingSessionId ? 'Save Changes' : 'Create Session'}
                    </button>
                  </form>
                )}

                {/* Bulk Add Form */}
                {showBulkAddForm && (
                  <form
                    onSubmit={handleBulkAddSessions}
                    className="bg-white rounded-2xl border border-slate-300 p-4 shadow-sm space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-800">
                        Bulk Generate Recurring Sessions
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowBulkAddForm(false)}
                        className="text-xs text-slate-500 hover:text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Season
                        </label>
                        <select
                          value={bulkForm.seasonId}
                          onChange={(e) =>
                            setBulkForm({ ...bulkForm, seasonId: e.target.value })
                          }
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        >
                          {sortedSeasons.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Start Date
                        </label>
                        <input
                          type="date"
                          required
                          value={bulkForm.startDate}
                          onChange={(e) =>
                            setBulkForm({ ...bulkForm, startDate: e.target.value })
                          }
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          End Date
                        </label>
                        <input
                          type="date"
                          required
                          value={bulkForm.endDate}
                          onChange={(e) =>
                            setBulkForm({ ...bulkForm, endDate: e.target.value })
                          }
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        Days of Week
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          [1, 'Mon'],
                          [2, 'Tue'],
                          [3, 'Wed'],
                          [4, 'Thu'],
                          [5, 'Fri'],
                          [6, 'Sat'],
                          [0, 'Sun'],
                        ].map(([dayNum, label]) => {
                          const active = bulkForm.daysOfWeek.includes(dayNum);
                          return (
                            <button
                              key={dayNum}
                              type="button"
                              onClick={() =>
                                setBulkForm((prev) => ({
                                  ...prev,
                                  daysOfWeek: active
                                    ? prev.daysOfWeek.filter((d) => d !== dayNum)
                                    : [...prev.daysOfWeek, dayNum],
                                }))
                              }
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                                active
                                  ? 'bg-teal-600 text-white border-teal-600'
                                  : 'bg-slate-50 text-slate-600 border-slate-200'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Time
                        </label>
                        <input
                          type="time"
                          required
                          value={bulkForm.time}
                          onChange={(e) => setBulkForm({ ...bulkForm, time: e.target.value })}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Type
                        </label>
                        <select
                          value={bulkForm.type}
                          onChange={(e) => setBulkForm({ ...bulkForm, type: e.target.value })}
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        >
                          <option value="Training">Training</option>
                          <option value="Friendly">Friendly</option>
                          <option value="Competition">Competition</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Location
                        </label>
                        <input
                          type="text"
                          required
                          value={bulkForm.location}
                          onChange={(e) =>
                            setBulkForm({ ...bulkForm, location: e.target.value })
                          }
                          className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 bg-slate-900 text-white text-xs font-bold rounded-xl hover:bg-slate-800"
                    >
                      Generate Sessions
                    </button>
                  </form>
                )}

                {/* Multi-select Delete Bar */}
                {selectedSessionIdsForDelete.length > 0 && (
                  <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-rose-800">
                      {selectedSessionIdsForDelete.length} session(s) selected
                    </span>
                    {confirmBulkDelete ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleBulkDeleteSessions}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 text-white"
                        >
                          Confirm Delete
                        </button>
                        <button
                          onClick={() => setConfirmBulkDelete(false)}
                          className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white text-slate-600 border border-slate-200"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmBulkDelete(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Selected
                      </button>
                    )}
                  </div>
                )}

                {/* Sessions Table (Left-Aligned Grid) */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <input
                      type="checkbox"
                      checked={
                        sortedAdminSessions.length > 0 &&
                        selectedSessionIdsForDelete.length === sortedAdminSessions.length
                      }
                      onChange={(e) =>
                        setSelectedSessionIdsForDelete(
                          e.target.checked ? sortedAdminSessions.map((s) => s.id) : []
                        )
                      }
                      className="rounded text-teal-600"
                    />
                    <div className="grid grid-cols-12 flex-1 gap-2 text-left">
                      <span className="col-span-4">Date</span>
                      <span className="col-span-2">Time</span>
                      <span className="col-span-3">Type</span>
                      <span className="col-span-3">Location</span>
                    </div>
                    <span className="w-24 text-right">Actions</span>
                  </div>

                  {sortedAdminSessions.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No sessions added yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {sortedAdminSessions.map((sess) => {
                        const seasonObj = seasons.find((s) => s.id === sess.seasonId);
                        const isChecked = selectedSessionIdsForDelete.includes(sess.id);

                        return (
                          <div
                            key={sess.id}
                            className={`px-4 py-3 flex items-center gap-3 text-xs ${
                              sess.hidden ? 'bg-slate-50/70 opacity-65' : ''
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) =>
                                setSelectedSessionIdsForDelete((prev) =>
                                  e.target.checked
                                    ? [...prev, sess.id]
                                    : prev.filter((id) => id !== sess.id)
                                )
                              }
                              className="rounded text-teal-600"
                            />

                            <div className="grid grid-cols-12 flex-1 gap-2 items-center text-left">
                              <div className="col-span-4">
                                <div className="font-semibold text-slate-800">
                                  {formatDisplayDate(sess.date)}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {seasonObj?.name || 'No Season'}
                                  {sess.cancelled ? ' • CANCELLED' : ''}
                                </div>
                              </div>
                              <div className="col-span-2 text-slate-600">
                                {formatTime12h(sess.time)}
                              </div>
                              <div className="col-span-3">
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                                  {sess.type}
                                </span>
                              </div>
                              <div className="col-span-3 text-slate-600 truncate">
                                {sess.location}
                              </div>
                            </div>

                            {/* Row Actions */}
                            <div className="w-24 flex items-center justify-end gap-1">
                              <button
                                onClick={() => handleToggleSessionCancelled(sess)}
                                title={sess.cancelled ? 'Uncancel session' : 'Cancel session'}
                                className={`p-1.5 rounded-lg ${
                                  sess.cancelled
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'text-slate-400 hover:bg-slate-100 hover:text-rose-600'
                                }`}
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleToggleSessionHidden(sess)}
                                title={sess.hidden ? 'Show session' : 'Hide session'}
                                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              >
                                {sess.hidden ? (
                                  <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingSessionId(sess.id);
                                  setSessionForm({
                                    seasonId: sess.seasonId,
                                    date: sess.date,
                                    time: sess.time,
                                    location: sess.location,
                                    type: sess.type,
                                    cancelled: sess.cancelled,
                                    cancelReason: sess.cancelReason || '',
                                  });
                                  setShowAddSessionForm(true);
                                  setShowBulkAddForm(false);
                                }}
                                title="Edit session"
                                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-teal-700"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteSingleId === sess.id ? (
                                <button
                                  onClick={() => handleDeleteSingleSession(sess.id)}
                                  className="px-1.5 py-1 rounded bg-rose-600 text-white text-[10px] font-bold"
                                >
                                  Sure?
                                </button>
                              ) : (
                                <button
                                  onClick={() => setConfirmDeleteSingleId(sess.id)}
                                  title="Delete session"
                                  className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* --------------------------------------------------------------- */}
            {/* ADMIN SUBTAB B: SEASONS & ROSTER                                */}
            {/* --------------------------------------------------------------- */}
            {adminSubTab === 'seasons' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Manage Season
                      </span>
                      <select
                        value={editingSeasonId}
                        onChange={(e) => setEditingSeasonId(e.target.value)}
                        className="text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-slate-800"
                      >
                        {sortedSeasons.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setShowNewSeasonForm((v) => !v)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-teal-600 text-white hover:bg-teal-700"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        New Season
                      </button>
                      {activeEditingSeason && (
                        <button
                          onClick={() => setSeasonToDelete(activeEditingSeason)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Create New Season Form */}
                  {showNewSeasonForm && (
                    <form
                      onSubmit={handleCreateSeason}
                      className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700">Create Season</span>
                        <button
                          type="button"
                          onClick={() => setShowNewSeasonForm(false)}
                          className="text-xs text-slate-500"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          required
                          placeholder="Season Name (e.g. AY28/29)"
                          value={newSeasonForm.name}
                          onChange={(e) =>
                            setNewSeasonForm({ ...newSeasonForm, name: e.target.value })
                          }
                          className="text-xs bg-white border border-slate-200 rounded-xl px-3 py-2"
                        />
                        <select
                          value={newSeasonForm.copyFromSeasonId}
                          onChange={(e) =>
                            setNewSeasonForm({
                              ...newSeasonForm,
                              copyFromSeasonId: e.target.value,
                            })
                          }
                          className="text-xs bg-white border border-slate-200 rounded-xl px-3 py-2"
                        >
                          <option value="">Start with empty roster</option>
                          {sortedSeasons.map((s) => (
                            <option key={s.id} value={s.id}>
                              Copy players from {s.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          required
                          value={newSeasonForm.startDate}
                          onChange={(e) =>
                            setNewSeasonForm({ ...newSeasonForm, startDate: e.target.value })
                          }
                          className="text-xs bg-white border border-slate-200 rounded-xl px-3 py-2"
                        />
                        <input
                          type="date"
                          required
                          value={newSeasonForm.endDate}
                          onChange={(e) =>
                            setNewSeasonForm({ ...newSeasonForm, endDate: e.target.value })
                          }
                          className="text-xs bg-white border border-slate-200 rounded-xl px-3 py-2"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2 bg-teal-600 text-white text-xs font-bold rounded-xl"
                      >
                        Save Season
                      </button>
                    </form>
                  )}

                  {/* Season Date Range + Roster Editor */}
                  {activeEditingSeason && (
                    <>
                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Start Date
                          </label>
                          <input
                            type="date"
                            value={activeEditingSeason.startDate}
                            onChange={(e) =>
                              handleUpdateSeasonDates(
                                activeEditingSeason.id,
                                'startDate',
                                e.target.value
                              )
                            }
                            className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            End Date
                          </label>
                          <input
                            type="date"
                            value={activeEditingSeason.endDate}
                            onChange={(e) =>
                              handleUpdateSeasonDates(
                                activeEditingSeason.id,
                                'endDate',
                                e.target.value
                              )
                            }
                            className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                          />
                        </div>
                      </div>

                      {/* Add Player to Season */}
                      <form onSubmit={handleAddPlayerToSeason} className="flex gap-2">
                        <input
                          type="text"
                          value={newPlayerNameInput}
                          onChange={(e) => setNewPlayerNameInput(e.target.value)}
                          placeholder="Add player name to this season..."
                          className="flex-1 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl hover:bg-slate-800"
                        >
                          Add
                        </button>
                      </form>

                      {/* Alphabetical Player Chips with Inline Edit & Remove */}
                      <div>
                        <div className="text-xs font-semibold text-slate-500 mb-2">
                          Season Roster ({activeEditingSeason.playerIds.length} players)
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {sortedPlayers
                            .filter((p) => activeEditingSeason.playerIds.includes(p.id))
                            .map((p) => (
                              <div
                                key={p.id}
                                className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs"
                              >
                                {editingPlayerId === p.id ? (
                                  <>
                                    <input
                                      type="text"
                                      value={editingPlayerNameVal}
                                      onChange={(e) => setEditingPlayerNameVal(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveEditedPlayerName(p.id);
                                      }}
                                      autoFocus
                                      className="w-24 bg-white border border-teal-400 rounded px-1.5 py-0.5 text-xs"
                                    />
                                    <button
                                      onClick={() => handleSaveEditedPlayerName(p.id)}
                                      className="text-emerald-600 hover:text-emerald-800"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <span className="font-medium text-slate-800">{p.name}</span>
                                    <button
                                      onClick={() => {
                                        setEditingPlayerId(p.id);
                                        setEditingPlayerNameVal(p.name);
                                      }}
                                      title="Edit player name"
                                      className="text-slate-400 hover:text-teal-600"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                    <button
                                      onClick={() => handleRemovePlayerFromSeason(p.id)}
                                      title="Remove from season"
                                      className="text-slate-400 hover:text-rose-600"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* --------------------------------------------------------------- */}
            {/* ADMIN SUBTAB C: PLAYER STATS & EXPORTS                          */}
            {/* --------------------------------------------------------------- */}
            {adminSubTab === 'stats' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BarChart2 className="w-4 h-4 text-teal-600" />
                      <select
                        value={statsSeasonId}
                        onChange={(e) => setStatsSeasonId(e.target.value)}
                        className="text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-slate-800"
                      >
                        {sortedSeasons.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={handleExportPlayerStatsCsv}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-teal-600 text-white hover:bg-teal-700"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export Stats
                      </button>
                      <button
                        onClick={handleExportCoachClaimCsv}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 text-white hover:bg-slate-900"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Coach Claim
                      </button>
                    </div>
                  </div>

                  {/* Player Filter + Show All / Clear All */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <input
                      type="text"
                      value={statsPlayerFilter}
                      onChange={(e) => setStatsPlayerFilter(e.target.value)}
                      placeholder="Filter player..."
                      className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          setSelectedStatsPlayerIds(statsSeasonPlayers.map((p) => p.id))
                        }
                        className="text-xs font-semibold text-teal-700 hover:underline"
                      >
                        Show All
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        onClick={() => setSelectedStatsPlayerIds([])}
                        className="text-xs font-semibold text-slate-500 hover:underline"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>

                  {/* Player Toggle Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {statsSeasonPlayers.map((p) => {
                      const active = selectedStatsPlayerIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          onClick={() =>
                            setSelectedStatsPlayerIds((prev) =>
                              active ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                            )
                          }
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                            active
                              ? 'bg-teal-50 text-teal-800 border-teal-300'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                          }`}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Stats Table */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Player</th>
                        <th className="px-3 py-2.5">Rate</th>
                        <th className="px-3 py-2.5">Attended</th>
                        <th className="px-3 py-2.5">Going</th>
                        <th className="px-3 py-2.5">Late</th>
                        <th className="px-3 py-2.5">Injured</th>
                        <th className="px-3 py-2.5">No</th>
                        <th className="px-3 py-2.5">Bibs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {playerStatsRows.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-2.5 font-semibold text-slate-800">{row.name}</td>
                          <td className="px-3 py-2.5 font-bold text-teal-700">{row.rate}%</td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {row.attended}/{row.totalActive}
                          </td>
                          <td className="px-3 py-2.5 text-emerald-700">{row.going}</td>
                          <td className="px-3 py-2.5 text-amber-700">{row.late}</td>
                          <td className="px-3 py-2.5 text-orange-700">{row.injured}</td>
                          <td className="px-3 py-2.5 text-rose-700">{row.no}</td>
                          <td className="px-3 py-2.5 font-semibold text-slate-700">
                            {row.bibCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* ADMIN PASSWORD MODAL */}
      {showAdminModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleAdminUnlock}
            className="bg-white rounded-2xl border border-slate-200 max-w-xs w-full p-5 shadow-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Admin Access</h3>
              <button
                type="button"
                onClick={() => setShowAdminModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="password"
              autoFocus
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Enter admin password"
              className="w-full text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            {passwordError && <p className="text-xs text-rose-600">{passwordError}</p>}
            <button
              type="submit"
              className="w-full py-2.5 bg-slate-900 text-white text-xs font-bold rounded-xl hover:bg-slate-800"
            >
              Unlock Admin Tab
            </button>
          </form>
        </div>
      )}

      {/* DELETE SEASON CONFIRMATION MODAL */}
      {seasonToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-rose-200 max-w-sm w-full p-5 shadow-xl space-y-3">
            <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
              <AlertTriangle className="w-5 h-5" />
              Delete {seasonToDelete.name}?
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently delete <strong>{seasonToDelete.name}</strong>, all sessions inside
              it, and any past players who are not part of another season. This action cannot be
              undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setSeasonToDelete(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteSeasonConfirm}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700"
              >
                Yes, Delete Season
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}