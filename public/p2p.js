// p2p.js - 联机对战（WebRTC 点对点）
(function () {
  'use strict';
  const ICE = { iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }
  ]};
  const $ = id => document.getElementById(id);
  const G = window.Game2048;
  if (!G) return;

  /* ============ DOM ============ */
  const codeEl = $('p2p-code'), statusEl = $('p2p-status'), helpEl = $('p2p-help');
  const p2p = { pc: null, dc: null, channel: null, role: null, cands: [], connected: false };
  let battleEnded = false, resultShown = false;

  function setStatus(text, isErr) {
    statusEl.textContent = text;
    statusEl.className = 'p2p-status' + (isErr ? ' err' : (p2p.connected ? ' ok' : ''));
  }
  function setHelp(text) { helpEl.textContent = text; }

  function encode(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  function decode(s) {
    try {
      const bin = atob(s.trim());
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { return null; }
  }

  function send(obj) {
    if (p2p.dc && p2p.dc.readyState === 'open') {
      try { p2p.dc.send(JSON.stringify(obj)); } catch (e) {}
    }
  }
  function sendState() {
    send({ t: 'state', grid: G.myBoard.getState().grid, score: G.myBoard.score, over: G.myBoard.over, won: G.myBoard.won });
  }

  function bindChannel(ch) {
    p2p.dc = ch;
    ch.onopen = function () { p2p.connected = true; setStatus('已连接 ✓ 开始对战！'); setHelp(''); sendState(); };
    ch.onmessage = function (e) { try { handleMsg(JSON.parse(e.data)); } catch (err) {} };
    ch.onclose = function () { p2p.connected = false; setStatus('连接已断开'); };
    ch.onerror = function () { p2p.connected = false; setStatus('连接出错', true); };
  }
  function onConnState() {
    const pc = p2p.pc;
    if (!pc) return;
    const st = pc.connectionState;
    if (st === 'connected') { p2p.connected = true; setStatus('已连接 ✓ 开始对战！'); }
    else if (st === 'failed' || st === 'closed') { p2p.connected = false; setStatus('连接失败/已关闭，请重试', true); }
    else if (st === 'disconnected') { p2p.connected = false; setStatus('连接不稳定…'); }
  }

  function handleMsg(m) {
    if (m.t === 'state') {
      G.oppBoard.setFromState(m);
      G.setOppScore(m.score, !!m.over);
      if (m.over && !G.myBoard.over && !resultShown) {
        setStatus('对方已结束（得分 ' + m.score + '），你可以继续冲分');
      }
      checkBattleEnd();
    } else if (m.t === 'rematch') {
      battleEnded = false; resultShown = false;
      G.myBoard.newGame(); G.clearOpp();
      G.hideOverlay(); setStatus('对方发起了再来一局 ✓');
    } else if (m.t === 'end') {
      if (!battleEnded) { battleEnded = true; showResult(); }
    }
  }

  function checkBattleEnd() {
    if (battleEnded || resultShown) return;
    if (G.myBoard.over && G.oppBoard.over) { battleEnded = true; showResult(); }
  }

  function showResult() {
    resultShown = true;
    const mine = G.myBoard.score, theirs = G.getOppScore();
    let title, result;
    if (mine > theirs) { title = '你赢了！🏆'; result = 'win'; }
    else if (mine < theirs) { title = '你输了 😢'; result = 'lose'; }
    else { title = '平局 🤝'; result = 'draw'; }
    G.addRecord({ type: 'battle', score: mine, oppScore: theirs, result, ts: Date.now() });
    G.showOverlay(title, '我 ' + mine + '  vs  对方 ' + theirs, '再来一局', rematch);
  }

  function rematch() {
    battleEnded = false; resultShown = false;
    G.myBoard.newGame(); G.clearOpp();
    G.hideOverlay(); send({ t: 'rematch' });
  }

  function forceEndBattle() {
    if (battleEnded) return;
    battleEnded = true; send({ t: 'end' }); showResult();
  }

  function cleanup() {
    if (p2p.dc) { try { p2p.dc.close(); } catch (e) {} }
    if (p2p.pc) { try { p2p.pc.close(); } catch (e) {} }
    p2p.pc = null; p2p.dc = null; p2p.channel = null; p2p.cands = []; p2p.role = null; p2p.connected = false;
  }

  async function startOffer() {
    cleanup(); p2p.role = 'creator'; setStatus('正在生成邀请码…');
    const pc = new RTCPeerConnection(ICE); p2p.pc = pc;
    pc.onicecandidate = function (e) { if (e.candidate) p2p.cands.push(e.candidate); };
    pc.onconnectionstatechange = onConnState;
    p2p.channel = pc.createDataChannel('game'); bindChannel(p2p.channel);
    try {
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      await G.sleep(2000);
      codeEl.value = encode({ type: 'offer', sdp: pc.localDescription.sdp, ice: p2p.cands.map(c => c.toJSON()) });
      setStatus('邀请码已生成');
      setHelp('① 复制邀请码发给对方 ② 对方粘贴后点「加入对战」 ③ 把对方发回的应答码粘贴回来 ④ 点「连接」');
    } catch (e) { setStatus('创建失败：' + e.message, true); cleanup(); }
  }

  async function joinBattle() {
    const obj = decode(codeEl.value.trim());
    if (!obj || obj.type !== 'offer') { setStatus('请先粘贴对方的邀请码', true); return; }
    cleanup(); p2p.role = 'joiner'; setStatus('正在生成应答码…');
    const pc = new RTCPeerConnection(ICE); p2p.pc = pc;
    pc.onicecandidate = function (e) { if (e.candidate) p2p.cands.push(e.candidate); };
    pc.onconnectionstatechange = onConnState;
    pc.ondatachannel = function (e) { bindChannel(e.channel); };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: obj.sdp });
      for (const c of obj.ice || []) { try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {} }
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
      await G.sleep(2000);
      codeEl.value = encode({ type: 'answer', sdp: pc.localDescription.sdp, ice: p2p.cands.map(c => c.toJSON()) });
      setStatus('应答码已生成');
      setHelp('把应答码复制发回给对方，对方粘贴后点「连接」，等待连接…');
    } catch (e) { setStatus('加入失败：' + e.message, true); cleanup(); }
  }

  async function doConnect() {
    if (!p2p.pc || p2p.role !== 'creator') { setStatus('请先点「创建对战」生成邀请码', true); return; }
    const obj = decode(codeEl.value.trim());
    if (!obj || obj.type !== 'answer') { setStatus('请粘贴对方发回的应答码', true); return; }
    setStatus('连接中…');
    try {
      await p2p.pc.setRemoteDescription({ type: 'answer', sdp: obj.sdp });
      for (const c of obj.ice || []) { try { await p2p.pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {} }
    } catch (e) { setStatus('连接失败：' + e.message, true); }
  }

  function copyText(text) {
    if (!text) { setStatus('没有可复制的内容', true); return; }
    const done = function () { setStatus('已复制 ✓'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else { fallbackCopy(text, done); }
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { setStatus('复制失败，请手动全选复制', true); }
    document.body.removeChild(ta);
  }

  $('btn-create').addEventListener('click', startOffer);
  $('btn-join').addEventListener('click', joinBattle);
  $('btn-connect').addEventListener('click', doConnect);
  $('btn-copy').addEventListener('click', function () { copyText(codeEl.value); });
  $('btn-disconnect').addEventListener('click', function () { cleanup(); codeEl.value = ''; setStatus('已断开'); });

  /* 注入真实实现到 game.js */
  G.setP2P({ sendState: sendState, forceEndBattle: forceEndBattle });
})();