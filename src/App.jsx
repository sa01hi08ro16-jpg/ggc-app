// =======================================================
// 　Ver-1.0　　2026.07.04版
// =======================================================

import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, onSnapshot, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { 
  Users, Calendar, Trophy, BarChart2, Printer, 
  Plus, Trash2, Edit2, CheckCircle, ChevronRight, Lock, Unlock, ArrowLeft, User
} from 'lucide-react';

// =======================================================
// 【重要】ご自身のFirebase設定に書き換えてください
// Firebaseコンソールでウェブアプリを追加した際に表示された情報をここに貼り付けます。
// =======================================================
const firebaseConfig = {
  apiKey: "AIzaSyCsz7l_vxijhIxmV_7PrfQvODriz0jKwSM",
  authDomain: "ggc-app-9157a.firebaseapp.com",
  projectId: "ggc-app-9157a",
  storageBucket: "ggc-app-9157a.firebasestorage.app",
  messagingSenderId: "854125142369",
  appId: "1:854125142369:web:2641c8727ecbf2fdd0e520"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const ADMIN_PASSWORD = '4321';

// ランキング計算ロジック（スコア小 ＞ 1打数大 ＞ 2打数大 ＞ 3打数大 ＞ 生年月日早）
const calculateRanking = (records, membersMap) => {
  return [...records].sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (a.holeInOne !== b.holeInOne) return b.holeInOne - a.holeInOne;
    if (a.twoHits !== b.twoHits) return b.twoHits - a.twoHits;
    if (a.threeHits !== b.threeHits) return b.threeHits - a.threeHits;
    
    const memA = membersMap[a.memberId];
    const memB = membersMap[b.memberId];
    if (memA?.birthDate && memB?.birthDate) {
      return new Date(memA.birthDate) - new Date(memB.birthDate);
    }
    return 0;
  }).map((record, index) => ({ ...record, rank: index + 1 }));
};

const getYearFromDate = (dateString) => {
  return dateString ? parseInt(dateString.substring(0, 4), 10) : new Date().getFullYear();
};

export default function App() {
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  
  const [members, setMembers] = useState([]);
  const [games, setGames] = useState([]);
  const [currentView, setCurrentView] = useState('dashboard');
  
  const currentYearActual = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYearActual);
  const [selectedGameId, setSelectedGameId] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  
  const [isEditingMember, setIsEditingMember] = useState(false);
  const [memberForm, setMemberForm] = useState({ id: '', name: '', birthDate: '', gender: 'male' });
  
  const [gameForm, setGameForm] = useState({ id: '', date: new Date().toISOString().split('T')[0], records: {} });
  const [selectedParticipants, setSelectedParticipants] = useState([]);
  const [inputStep, setInputStep] = useState(1);

  // 匿名認証の有効化
  useEffect(() => {
    signInAnonymously(auth).catch(error => console.error("Auth error:", error));
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  // データの同期取得
  useEffect(() => {
    if (!user) return;
    
    const membersRef = collection(db, 'members');
    const unsubMembers = onSnapshot(membersRef, (snapshot) => {
      const membersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setMembers(membersData);
    }, (err) => console.error(err));

    const gamesRef = collection(db, 'games');
    const unsubGames = onSnapshot(gamesRef, (snapshot) => {
      const gamesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      gamesData.sort((a, b) => new Date(b.date) - new Date(a.date));
      setGames(gamesData);
      if (gamesData.length > 0 && !selectedGameId) {
        setSelectedGameId(gamesData[0].id);
      }
    }, (err) => console.error(err));

    return () => { unsubMembers(); unsubGames(); };
  }, [user]);

  const membersMap = useMemo(() => {
    return members.reduce((acc, member) => { acc[member.id] = member; return acc; }, {});
  }, [members]);

  const availableYears = useMemo(() => {
    const years = new Set(games.map(g => getYearFromDate(g.date)));
    years.add(currentYearActual);
    return Array.from(years).sort((a, b) => b - a);
  }, [games, currentYearActual]);

  const gamesInSelectedYear = useMemo(() => {
    return games.filter(g => getYearFromDate(g.date) === selectedYear);
  }, [games, selectedYear]);

  // Actions
  const handleAdminLogin = () => {
    if (adminPasswordInput === ADMIN_PASSWORD) {
      setIsAdmin(true); setShowAdminLogin(false); setAdminPasswordInput('');
    } else {
      alert('パスワードが違います');
    }
  };

  const saveMember = async () => {
    if (!memberForm.name || !memberForm.birthDate) return alert('氏名と生年月日は必須です');
    const id = memberForm.id || Date.now().toString();
    await setDoc(doc(db, 'members', id), {
      name: memberForm.name, birthDate: memberForm.birthDate, gender: memberForm.gender,
      active: true, updatedAt: new Date().toISOString()
    }, { merge: true });
    setMemberForm({ id: '', name: '', birthDate: '', gender: 'male' });
    setIsEditingMember(false);
  };

  const deleteMember = async (id) => {
    if (window.confirm('この会員情報を削除しますか？')) {
      await deleteDoc(doc(db, 'members', id));
    }
  };

  const startScoreInput = (game = null) => {
    if (game) {
      const recordsMap = {};
      game.records.forEach(r => recordsMap[r.memberId] = r);
      setGameForm({ id: game.id, date: game.date, records: recordsMap });
      setSelectedParticipants(game.records.map(r => r.memberId));
    } else {
      setGameForm({ id: '', date: new Date().toISOString().split('T')[0], records: {} });
      setSelectedParticipants([]);
    }
    setInputStep(1);
    setCurrentView('score_input');
  };

  const saveGame = async () => {
    const recordsToSave = selectedParticipants.map(mid => {
      const rec = gameForm.records[mid] || {};
      return {
        memberId: mid, score: parseInt(rec.score) || 0, holeInOne: parseInt(rec.holeInOne) || 0,
        twoHits: parseInt(rec.twoHits) || 0, threeHits: parseInt(rec.threeHits) || 0,
      };
    });
    const gameId = gameForm.id || Date.now().toString();
    await setDoc(doc(db, 'games', gameId), {
      date: gameForm.date, year: getYearFromDate(gameForm.date),
      records: recordsToSave, updatedAt: new Date().toISOString()
    });
    setCurrentView('daily_ranking');
    setSelectedGameId(gameId);
  };

  const handlePrint = () => window.print();

  // --- Views ---
  const renderDashboard = () => (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-emerald-600 text-white p-8 rounded-2xl shadow-lg relative overflow-hidden">
        <div className="relative z-10">
          <h2 className="text-3xl font-bold mb-2">太宰府市佐野グラウンドゴルフクラブ</h2>
          <p className="text-emerald-100 text-lg">成績管理システムへようこそ</p>
        </div>
        <Trophy className="absolute -right-4 -bottom-4 w-48 h-48 text-emerald-500 opacity-30" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div onClick={() => setCurrentView('daily_ranking')} className="bg-white p-6 rounded-xl shadow cursor-pointer hover:shadow-md transition border-l-4 border-blue-500">
          <Calendar className="w-8 h-8 text-blue-500 mb-2" />
          <h3 className="font-bold text-gray-700">試合結果の確認</h3>
          <p className="text-sm text-gray-500 mt-1">各試合の成績と順位表</p>
        </div>
        <div onClick={() => setCurrentView('yearly_ranking')} className="bg-white p-6 rounded-xl shadow cursor-pointer hover:shadow-md transition border-l-4 border-amber-500">
          <Trophy className="w-8 h-8 text-amber-500 mb-2" />
          <h3 className="font-bold text-gray-700">年間成績表</h3>
          <p className="text-sm text-gray-500 mt-1">年間の累計成績と平均</p>
        </div>
        <div onClick={() => { setCurrentView('personal_stats'); setSelectedMemberId(members[0]?.id || ''); }} className="bg-white p-6 rounded-xl shadow cursor-pointer hover:shadow-md transition border-l-4 border-purple-500">
          <BarChart2 className="w-8 h-8 text-purple-500 mb-2" />
          <h3 className="font-bold text-gray-700">個人成績の推移</h3>
          <p className="text-sm text-gray-500 mt-1">個人の成績グラフと履歴</p>
        </div>
        {isAdmin && (
          <div onClick={() => startScoreInput()} className="bg-white p-6 rounded-xl shadow cursor-pointer hover:shadow-md transition border-l-4 border-emerald-500">
            <Plus className="w-8 h-8 text-emerald-500 mb-2" />
            <h3 className="font-bold text-gray-700">成績の入力</h3>
            <p className="text-sm text-gray-500 mt-1">新しい試合結果を登録</p>
          </div>
        )}
      </div>
    </div>
  );

  const renderMemberManager = () => {
    if (!isAdmin) return <div className="p-4 text-red-500">権限がありません</div>;
    return (
      <div className="space-y-6 animate-fade-in print:hidden">
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-bold text-gray-800">会員管理</h2>
          <button onClick={() => { setMemberForm({ id: '', name: '', birthDate: '', gender: 'male' }); setIsEditingMember(true); }} className="bg-emerald-600 text-white px-4 py-2 rounded-lg flex items-center hover:bg-emerald-700">
            <Plus className="w-4 h-4 mr-2" /> 新規会員登録
          </button>
        </div>
        {isEditingMember && (
          <div className="bg-white p-6 rounded-xl shadow border border-emerald-100">
            <h3 className="font-bold mb-4">{memberForm.id ? '会員情報の編集' : '新規会員の登録'}</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div><label className="block text-sm text-gray-600 mb-1">氏名</label><input type="text" value={memberForm.name} onChange={e => setMemberForm({...memberForm, name: e.target.value})} className="w-full border p-2 rounded focus:ring-2 outline-none" /></div>
              <div><label className="block text-sm text-gray-600 mb-1">生年月日</label><input type="date" value={memberForm.birthDate} onChange={e => setMemberForm({...memberForm, birthDate: e.target.value})} className="w-full border p-2 rounded focus:ring-2 outline-none" /></div>
              <div><label className="block text-sm text-gray-600 mb-1">性別</label><select value={memberForm.gender} onChange={e => setMemberForm({...memberForm, gender: e.target.value})} className="w-full border p-2 rounded focus:ring-2 outline-none"><option value="male">男性</option><option value="female">女性</option></select></div>
            </div>
            <div className="mt-4 flex gap-2"><button onClick={saveMember} className="bg-emerald-600 text-white px-4 py-2 rounded shadow hover:bg-emerald-700">保存</button><button onClick={() => setIsEditingMember(false)} className="bg-gray-200 text-gray-700 px-4 py-2 rounded hover:bg-gray-300">キャンセル</button></div>
          </div>
        )}
        <div className="bg-white rounded-xl shadow overflow-hidden">
          <table className="w-full text-left">
            <thead className="bg-gray-50 border-b"><tr><th className="p-4 font-semibold text-gray-600">氏名</th><th className="p-4 font-semibold text-gray-600">性別</th><th className="p-4 font-semibold text-gray-600">生年月日</th><th className="p-4 font-semibold text-gray-600 text-right">操作</th></tr></thead>
            <tbody>
              {members.map(m => (
                <tr key={m.id} className="border-b hover:bg-gray-50">
                  <td className={`p-4 font-medium ${m.gender === 'female' ? 'text-red-600' : 'text-gray-800'}`}>{m.name}</td>
                  <td className="p-4 text-gray-600">{m.gender === 'female' ? '女性' : '男性'}</td>
                  <td className="p-4 text-gray-600">{m.birthDate}</td>
                  <td className="p-4 text-right space-x-2">
                    <button onClick={() => { setMemberForm(m); setIsEditingMember(true); }} className="text-blue-500 hover:bg-blue-50 p-2 rounded-full"><Edit2 className="w-4 h-4" /></button>
                    <button onClick={() => deleteMember(m.id)} className="text-red-500 hover:bg-red-50 p-2 rounded-full"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderScoreInput = () => {
    if (!isAdmin) return null;
    const handleScoreChange = (mid, field, val) => setGameForm(p => ({...p, records: {...p.records, [mid]: {...p.records[mid], [field]: val}}}));
    return (
      <div className="bg-white rounded-xl shadow p-6 animate-fade-in print:hidden">
        <h2 className="text-2xl font-bold text-gray-800 mb-6 border-b pb-2">成績の入力</h2>
        {inputStep === 1 && (
          <div className="max-w-md">
            <label className="block text-gray-700 font-bold mb-2">試合日</label>
            <input type="date" value={gameForm.date} onChange={(e) => setGameForm({...gameForm, date: e.target.value})} className="w-full border p-3 rounded-lg outline-none text-lg" />
            <button onClick={() => setInputStep(2)} className="w-full bg-emerald-600 text-white p-3 rounded-lg font-bold mt-4">次へ</button>
          </div>
        )}
        {inputStep === 2 && (
          <div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-h-96 overflow-y-auto p-2">
              {members.map(m => (
                <div key={m.id} onClick={() => setSelectedParticipants(p => p.includes(m.id) ? p.filter(id => id !== m.id) : [...p, m.id])} className={`p-3 rounded-lg border-2 cursor-pointer ${selectedParticipants.includes(m.id) ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200'}`}>
                  {m.name} {selectedParticipants.includes(m.id) && <CheckCircle className="inline w-4 h-4 text-emerald-500 ml-1" />}
                </div>
              ))}
            </div>
            <div className="flex justify-between mt-6"><button onClick={() => setInputStep(1)} className="px-4 py-2">戻る</button><button onClick={() => {if(selectedParticipants.length===0) return alert('選択してください'); setInputStep(3);}} className="bg-emerald-600 text-white px-8 py-2 rounded-lg font-bold">成績入力へ</button></div>
          </div>
        )}
        {inputStep === 3 && (
          <div>
            <table className="w-full text-left">
              <thead className="bg-gray-50 border-b-2"><tr><th className="p-3">氏名</th><th className="p-3">スコア</th><th className="p-3">1打数</th><th className="p-3">2打数</th><th className="p-3">3打数</th></tr></thead>
              <tbody className="divide-y">
                {selectedParticipants.map(mid => {
                  const m = membersMap[mid]; const rec = gameForm.records[mid] || {score:'', holeInOne:'', twoHits:'', threeHits:''};
                  return (
                    <tr key={mid}>
                      <td className={`p-3 ${m?.gender === 'female' ? 'text-red-500' : ''}`}>{m?.name}</td>
                      <td className="p-2"><input type="number" value={rec.score} onChange={e => handleScoreChange(mid, 'score', e.target.value)} className="w-full border p-2 rounded bg-yellow-50 text-center font-bold" /></td>
                      <td className="p-2"><input type="number" value={rec.holeInOne} onChange={e => handleScoreChange(mid, 'holeInOne', e.target.value)} className="w-full border p-2 rounded text-center" /></td>
                      <td className="p-2"><input type="number" value={rec.twoHits} onChange={e => handleScoreChange(mid, 'twoHits', e.target.value)} className="w-full border p-2 rounded text-center" /></td>
                      <td className="p-2"><input type="number" value={rec.threeHits} onChange={e => handleScoreChange(mid, 'threeHits', e.target.value)} className="w-full border p-2 rounded text-center" /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div className="flex justify-between mt-6"><button onClick={() => setInputStep(2)} className="px-4 py-2">戻る</button><button onClick={saveGame} className="bg-emerald-600 text-white px-10 py-3 rounded-lg font-bold">保存して集計</button></div>
          </div>
        )}
      </div>
    );
  };

  const renderDailyRanking = () => {
    const game = games.find(g => g.id === selectedGameId);
    let rankedRecords = game ? calculateRanking(game.records, membersMap) : [];
    return (
      <div className="space-y-4 animate-fade-in print:bg-white">
        <div className="flex justify-between items-center print:hidden bg-white p-4 rounded-xl shadow">
          <select value={selectedGameId} onChange={e => setSelectedGameId(e.target.value)} className="border p-2 rounded-lg bg-gray-50 outline-none">
            {games.map(g => <option key={g.id} value={g.id}>{g.date} 開催</option>)}
          </select>
          <div className="flex space-x-2">
            {isAdmin && game && <button onClick={() => startScoreInput(game)} className="bg-yellow-100 text-yellow-700 px-4 py-2 rounded-lg">修正</button>}
            <button onClick={handlePrint} className="bg-blue-600 text-white px-4 py-2 rounded-lg flex items-center"><Printer className="w-4 h-4 mr-2" /> 印刷</button>
          </div>
        </div>
        {game && (
          <div className="bg-white rounded-xl shadow-lg p-8 print:shadow-none">
            <h1 className="text-2xl font-bold text-center mb-2">太宰府市佐野GGC 成績一覧表</h1>
            <div className="flex justify-between border-b-2 border-gray-800 pb-2 mb-4"><span className="font-bold">試合日: {game.date}</span><span className="font-bold">参加: {game.records.length}名</span></div>
            <table className="w-full text-center border-collapse">
              <thead><tr className="bg-gray-100 border-b-2 border-gray-400"><th className="py-2">順位</th><th className="py-2 text-left">氏名</th><th className="py-2">スコア</th><th className="py-2">1打数</th><th className="py-2">2打数</th><th className="py-2">3打数</th></tr></thead>
              <tbody>
                {rankedRecords.map(r => {
                  const m = membersMap[r.memberId]; if(!m) return null;
                  return (
                    <tr key={r.memberId} className="border-b">
                      <td className="py-3 font-bold">{r.rank} 位</td>
                      <td className={`py-3 text-left font-bold ${m.gender === 'female' ? 'text-red-500' : ''}`}>{m.name}</td>
                      <td className={`py-3 font-bold text-xl ${r.score < 80 ? 'text-red-500' : ''}`}>{r.score}</td>
                      <td className="py-3">{r.holeInOne}</td><td className="py-3">{r.twoHits}</td><td className="py-3">{r.threeHits}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const renderYearlyRanking = () => {
    const stats = {};
    gamesInSelectedYear.forEach(game => {
      game.records.forEach(r => {
        if (!stats[r.memberId]) stats[r.memberId] = { memberId: r.memberId, games: 0, totalScore: 0, holeInOne: 0, twoHits: 0, threeHits: 0 };
        stats[r.memberId].games += 1; stats[r.memberId].totalScore += r.score; stats[r.memberId].holeInOne += r.holeInOne; stats[r.memberId].twoHits += r.twoHits; stats[r.memberId].threeHits += r.threeHits;
      });
    });
    const recordsForRanking = Object.values(stats).filter(s => s.games > 0).map(s => ({...s, score: parseFloat((s.totalScore / s.games).toFixed(1))}));
    const rankedYearly = calculateRanking(recordsForRanking, membersMap);

    return (
      <div className="space-y-4 animate-fade-in print:bg-white">
        <div className="flex justify-between items-center print:hidden bg-white p-4 rounded-xl shadow">
          <select value={selectedYear} onChange={e => setSelectedYear(parseInt(e.target.value))} className="border p-2 rounded-lg bg-gray-50 outline-none">
            {availableYears.map(y => <option key={y} value={y}>{y}年度</option>)}
          </select>
          <button onClick={handlePrint} className="bg-amber-600 text-white px-4 py-2 rounded-lg flex items-center"><Printer className="w-4 h-4 mr-2" /> 印刷</button>
        </div>
        <div className="bg-white rounded-xl shadow-lg p-8 print:shadow-none">
           <h1 className="text-2xl font-bold text-center mb-2">太宰府市佐野GGC 年間成績一覧表</h1>
           <div className="flex justify-between border-b-2 border-gray-800 pb-2 mb-4"><span className="font-bold">{selectedYear}年度</span><span className="font-bold">全{gamesInSelectedYear.length}試合</span></div>
           <table className="w-full text-center border-collapse">
            <thead><tr className="bg-gray-100 border-b-2 border-gray-400"><th className="py-2">順位</th><th className="py-2 text-left">氏名</th><th className="py-2">試合数</th><th className="py-2 text-amber-800">平均スコア</th><th className="py-2">累計1打数</th><th className="py-2">累計2打数</th><th className="py-2">累計3打数</th></tr></thead>
            <tbody>
              {rankedYearly.map(r => {
                const m = membersMap[r.memberId]; if(!m) return null;
                return (
                  <tr key={r.memberId} className="border-b">
                    <td className="py-3 font-bold">{r.rank} 位</td>
                    <td className={`py-3 text-left font-bold ${m.gender === 'female' ? 'text-red-500' : ''}`}>{m.name}</td>
                    <td className="py-3">{r.games}</td>
                    <td className={`py-3 font-bold text-xl bg-amber-50 ${r.score < 80 ? 'text-red-500' : ''}`}>{r.score.toFixed(1)}</td>
                    <td className="py-3">{r.holeInOne}</td><td className="py-3">{r.twoHits}</td><td className="py-3">{r.threeHits}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderPersonalStats = () => {
    const member = membersMap[selectedMemberId];
    const gamesAsc = [...gamesInSelectedYear].sort((a, b) => new Date(a.date) - new Date(b.date));
    const progressData = []; const myGameHistory = []; const cumulativeStatsAll = {};

    gamesAsc.forEach((game, index) => {
      let myDailyRecord = null; let myDailyRank = null;
      const dailyRanking = calculateRanking(game.records, membersMap);
      
      game.records.forEach(rec => {
        // 修正：1打数〜3打数を集計データに含める
        if (!cumulativeStatsAll[rec.memberId]) cumulativeStatsAll[rec.memberId] = { score: 0, holeInOne: 0, twoHits: 0, threeHits: 0, games: 0 };
        cumulativeStatsAll[rec.memberId].score += rec.score;
        cumulativeStatsAll[rec.memberId].holeInOne += rec.holeInOne;
        cumulativeStatsAll[rec.memberId].twoHits += rec.twoHits;
        cumulativeStatsAll[rec.memberId].threeHits += rec.threeHits;
        cumulativeStatsAll[rec.memberId].games += 1;
        if (rec.memberId === selectedMemberId) { myDailyRecord = rec; myDailyRank = dailyRanking.find(r => r.memberId === selectedMemberId)?.rank; }
      });

      // 修正：年間成績表と同じく、少数第一位での丸めと、タイブレーカー情報（1〜3打数）を順位判定に渡す
      const currentRankingList = Object.keys(cumulativeStatsAll).map(mid => ({
        memberId: mid, 
        score: parseFloat((cumulativeStatsAll[mid].score / cumulativeStatsAll[mid].games).toFixed(1)), 
        holeInOne: cumulativeStatsAll[mid].holeInOne, 
        twoHits: cumulativeStatsAll[mid].twoHits, 
        threeHits: cumulativeStatsAll[mid].threeHits 
      }));
      const sortedCumul = calculateRanking(currentRankingList, membersMap);
      const myCumulRank = sortedCumul.find(s => s.memberId === selectedMemberId)?.rank;

      if (myDailyRecord) {
        // 修正：テーブル用に年間順位（cumulRank）と平均スコア（averageScore）のデータを追加
        const averageScore = parseFloat((cumulativeStatsAll[selectedMemberId].score / cumulativeStatsAll[selectedMemberId].games).toFixed(1));
        myGameHistory.push({ date: game.date, gameName: `第${index + 1}戦`, rank: myDailyRank, score: myDailyRecord.score, cumulRank: myCumulRank, averageScore: averageScore });
      }

      if (cumulativeStatsAll[selectedMemberId]) {
        progressData.push({ name: `${index + 1}戦後`, averageScore: parseFloat((cumulativeStatsAll[selectedMemberId].score / cumulativeStatsAll[selectedMemberId].games).toFixed(1)), rank: myCumulRank });
      }
    });

    // 追加：グラフの順位軸(右側)の上端・下端の目盛りを確実に表示させるための設定
    const ranks = progressData.map(d => d.rank);
    let minRankInChart = ranks.length > 0 ? Math.min(...ranks) : 1;
    let maxRankInChart = ranks.length > 0 ? Math.max(...ranks) : 5;
    
    // 値が1つだけ、あるいは全部同じ順位の場合の対応（グラフが潰れるのを防ぐ）
    if (minRankInChart === maxRankInChart) {
      minRankInChart = Math.max(1, minRankInChart - 1);
      maxRankInChart = maxRankInChart + 1;
    }

    const rankTicks = [];
    for (let i = minRankInChart; i <= maxRankInChart; i++) {
      if (maxRankInChart - minRankInChart <= 10) {
         rankTicks.push(i); // 範囲が狭い場合は全ての順位を目盛りに
      } else {
         if (i === minRankInChart || i === maxRankInChart || i % 5 === 0) {
            rankTicks.push(i); // 範囲が広い場合は5飛び＋両端
         }
      }
    }

    return (
      <div className="space-y-4 animate-fade-in print:bg-white">
        <div className="flex justify-between items-center print:hidden bg-white p-4 rounded-xl shadow">
          <div className="flex space-x-4">
             <select value={selectedYear} onChange={e => setSelectedYear(parseInt(e.target.value))} className="border p-2 rounded-lg bg-gray-50 outline-none">{availableYears.map(year => <option key={year} value={year}>{year}年度</option>)}</select>
            <select value={selectedMemberId} onChange={e => setSelectedMemberId(e.target.value)} className="border p-2 rounded-lg bg-gray-50 outline-none font-bold"><option value="" disabled>会員を選択</option>{members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
          </div>
          <button onClick={handlePrint} className="bg-purple-600 text-white px-4 py-2 rounded-lg flex items-center" disabled={!member}><Printer className="w-4 h-4 mr-2" /> 印刷</button>
        </div>
        {member && (
          <div className="bg-white rounded-xl shadow-lg p-8 print:shadow-none">
            <h1 className="text-3xl font-bold mb-6 border-b-2 border-purple-200 pb-2">{member.name} の成績 ({selectedYear}年度)</h1>
            {progressData.length > 0 && (
              <div className="h-64 w-full mb-8">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={progressData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" />
                    {/* 左の縦軸（スコア） */}
                    <YAxis yAxisId="left" reversed={true} domain={['dataMin - 2', 'dataMax + 2']} label={{ value: '平均スコア', angle: -90, position: 'insideLeft' }}/>
                    {/* 右の縦軸（順位）: domainをデータの最小値・最大値に設定し、interval={0}で目盛りを間引かず全て表示 */}
                    <YAxis yAxisId="right" orientation="right" reversed={true} domain={[minRankInChart, maxRankInChart]} ticks={rankTicks} interval={0} allowDecimals={false} label={{ value: '年間順位', angle: 90, position: 'insideRight' }}/>
                    <Tooltip />
                    <Legend />
                    <Line yAxisId="left" type="monotone" dataKey="averageScore" name="平均スコア" stroke="#8B5CF6" strokeWidth={3} />
                    {/* type="linear" に変更して直線の折れ線グラフに */}
                    <Line yAxisId="right" type="linear" dataKey="rank" name="年間順位" stroke="#F59E0B" strokeWidth={3} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            <table className="w-full text-center border-collapse">
              <thead><tr className="bg-purple-50"><th className="py-2 text-left">日付</th><th className="py-2">順位</th><th className="py-2">スコア</th><th className="py-2 text-amber-700">年間順位</th><th className="py-2 text-purple-700">平均スコア</th></tr></thead>
              <tbody>
                {myGameHistory.map((h, i) => (
                  <tr key={i} className="border-b"><td className="py-3 text-left">{h.date} ({h.gameName})</td><td className="py-3 font-bold">{h.rank} 位</td><td className="py-3 font-bold text-lg">{h.score}</td><td className="py-3 font-bold text-amber-600 bg-amber-50">{h.cumulRank} 位</td><td className="py-3 font-bold text-purple-600 bg-purple-50">{h.averageScore.toFixed(1)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col md:flex-row text-gray-800 font-sans">
      <div className="bg-gray-900 text-white md:w-64 flex-shrink-0 print:hidden">
        <div className="p-4 border-b border-gray-800 flex items-center space-x-3"><div className="w-10 h-10 bg-emerald-500 rounded-full flex items-center justify-center"><Trophy className="w-6 h-6 text-white" /></div><h1 className="font-bold leading-tight">GGC成績管理</h1></div>
        <nav className="p-4 space-y-2">
          <button onClick={() => setCurrentView('dashboard')} className={`w-full text-left px-4 py-3 rounded-lg flex items-center ${currentView === 'dashboard' ? 'bg-emerald-600' : ''}`}><BarChart2 className="w-5 h-5 mr-3"/> トップ画面</button>
          <button onClick={() => setCurrentView('daily_ranking')} className={`w-full text-left px-4 py-3 rounded-lg flex items-center ${currentView === 'daily_ranking' ? 'bg-blue-600' : ''}`}><Calendar className="w-5 h-5 mr-3"/> 試合結果</button>
          <button onClick={() => setCurrentView('yearly_ranking')} className={`w-full text-left px-4 py-3 rounded-lg flex items-center ${currentView === 'yearly_ranking' ? 'bg-amber-600' : ''}`}><Trophy className="w-5 h-5 mr-3"/> 年間成績表</button>
          <button onClick={() => {setCurrentView('personal_stats'); if(!selectedMemberId && members.length>0) setSelectedMemberId(members[0].id);}} className={`w-full text-left px-4 py-3 rounded-lg flex items-center ${currentView === 'personal_stats' ? 'bg-purple-600' : ''}`}><User className="w-5 h-5 mr-3"/> 個人成績</button>
          <div className="pt-4 mt-4 border-t border-gray-800">
            {isAdmin ? (
              <><button onClick={() => startScoreInput()} className={`w-full text-left px-4 py-3 rounded-lg flex items-center ${currentView === 'score_input' ? 'bg-emerald-600' : ''}`}><Plus className="w-5 h-5 mr-3"/> 成績を入力</button><button onClick={() => setCurrentView('members')} className={`w-full text-left px-4 py-3 rounded-lg flex items-center ${currentView === 'members' ? 'bg-gray-700' : ''}`}><Users className="w-5 h-5 mr-3"/> 会員管理</button></>
            ) : (<button onClick={() => setShowAdminLogin(true)} className="w-full text-left px-4 py-3 text-gray-400 hover:text-white flex items-center"><Lock className="w-5 h-5 mr-3"/> 管理者ログイン</button>)}
          </div>
        </nav>
        {isAdmin && <div className="p-4 border-t border-gray-800 absolute bottom-0 w-64"><button onClick={() => setIsAdmin(false)} className="w-full text-left px-4 py-2 text-sm text-gray-400 flex items-center"><Unlock className="w-4 h-4 mr-2"/> モード終了</button></div>}
      </div>

      <div className="flex-1 overflow-auto bg-gray-50 print:bg-white"><div className="p-4 md:p-8 max-w-6xl mx-auto print:p-0">{currentView === 'dashboard' && renderDashboard()}{currentView === 'members' && renderMemberManager()}{currentView === 'score_input' && renderScoreInput()}{currentView === 'daily_ranking' && renderDailyRanking()}{currentView === 'yearly_ranking' && renderYearlyRanking()}{currentView === 'personal_stats' && renderPersonalStats()}</div></div>

      {showAdminLogin && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"><div className="bg-white rounded-xl p-6 max-w-sm w-full"><h3 className="text-xl font-bold mb-4">管理者ログイン</h3><input type="password" placeholder="パスワード (admin)" value={adminPasswordInput} onChange={e => setAdminPasswordInput(e.target.value)} className="w-full border p-3 rounded-lg mb-4" /><div className="flex gap-2"><button onClick={handleAdminLogin} className="flex-1 bg-emerald-600 text-white py-2 rounded-lg">ログイン</button><button onClick={() => setShowAdminLogin(false)} className="flex-1 bg-gray-200 py-2 rounded-lg">キャンセル</button></div></div></div>
      )}
      <style dangerouslySetInnerHTML={{__html: `@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } } .animate-fade-in { animation: fadeIn 0.3s ease-out forwards; } @media print { body { -webkit-print-color-adjust: exact; } @page { size: A4 portrait; margin: 15mm; } }`}} />
    </div>
  );
}