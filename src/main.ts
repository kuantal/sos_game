import './styles.css';
import QRCode from 'qrcode';
import { chooseAIMove } from './ai.js';
import { createGame, getWinner, isValidGameState, playMove, undoMove, type AIDifficulty, type GameState, type Letter, type PaperStyle } from './game.js';
import { recognizeLetter, type StrokePoint } from './handwriting.js';
import { OnlineClient } from './online.js';
import type { InviteNotice, PublicPlayer, RoomSettings, RoomSnapshot } from './online-types.js';

const STORAGE_KEY = 'sos-notebook-game-v1';
const ONLINE_ROOM_KEY = 'sos-online-room-v1';
const app = document.querySelector<HTMLDivElement>('#app')!;

let game: GameState | null = loadGame();
let selectedCell: { row: number; col: number } | null = null;
let activeLetter: Letter = 'S';
let activeStroke: { cell: HTMLButtonElement; pointerId: number; points: StrokePoint[]; moved: boolean; preview: SVGSVGElement; path: SVGPathElement; width: number; height: number } | null = null;
let clickToSuppress: HTMLButtonElement | null = null;
let setup = { playerCount: 2, rows: 20, cols: 20, preset: 'notebook', aiOpponent: false, aiDifficulty: 'medium' as AIDifficulty, paperStyle: 'classic' as PaperStyle };
if (game?.paperStyle) setup.paperStyle = game.paperStyle;
let playerNames = ['Oyuncu 1', 'Oyuncu 2', 'Oyuncu 3', 'Oyuncu 4'];
let statusMessage = '';
let aiTimer: number | null = null;
let moveToAnimate: number | null = null;
let isGameMenuOpen = false;
let isNewGameConfirmOpen = false;
type OnlineMode = 'setup' | 'profile' | 'lobby' | 'room' | 'playing';
let onlineMode: OnlineMode = 'setup';
let onlineClient: OnlineClient | null = null;
let onlineProfile: { id: string; name: string } | null = null;
let onlineConnected = false;
let onlineStatus = '';
let onlinePlayers: PublicPlayer[] = [];
let onlineInvites: InviteNotice[] = [];
let outgoingInvites: Array<{ id: string; toPlayerId: string; toName: string; expiresAt: number }> = [];
let onlineRoom: RoomSnapshot | null = null;
let onlineSearching = false;
let onlineVisible = false;
let onlineSettings: RoomSettings = { rows: 10, cols: 10, paperStyle: 'classic' };
let onlineMovePending = false;
let onlineViewportFallback = false;
let isFullscreen = false;
let pendingInviteToken: string | null = null;
let onlineInviteLink: string | null = null;
let lastFullscreenChangeAt = 0;
let isQrDialogOpening = false;

function shell(content: string, cleanGame = false, gameSurface = false, showQr = false): string {
  const immersiveClass = cleanGame || (gameSurface && (isFullscreen || onlineViewportFallback));
  return `<div class="app-shell${gameSurface ? ' app-shell-game' : ''}${immersiveClass ? ' app-shell-online-game' : ''}${onlineViewportFallback && gameSurface ? ' online-viewport-fallback' : ''}">
    ${cleanGame || gameSurface ? '' : `<header class="topbar">
      <a class="brand" href="#" aria-label="SOS oyunu ana sayfa">
        <span class="brand-mark" aria-hidden="true">S.O.S</span>
        <span class="brand-copy"><strong>Kareli Defter</strong><span>Arkadaşlarla SOS</span></span>
      </a>
      <div class="topbar-actions"><span class="top-note">Bir kalem, bir kareli sayfa, bolca dikkat.</span>${showQr ? `<button class="qr-trigger" type="button" data-action="show-current-qr" aria-label="Bu sayfayı telefonda açmak için QR kodunu göster"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM19 14h2v2h-2zM19 19h2v2h-2zM14 19h2v2h-2zM7 7H6v1h1zM18 7h-1v1h1zM7 18H6v1h1z" /></svg><span>Mobilde aç</span></button>` : ''}</div>
    </header>`}
    <main>${content}</main>
  </div>`;
}

const aiDifficultyLabels: Record<AIDifficulty, string> = {
  easy: 'Kolay',
  medium: 'Orta',
  hard: 'Zor',
};

const aiThinkingStages: Record<AIDifficulty, string[]> = {
  easy: ['Kolay: boş karelere bakıyor…', 'Kolay: rastgele seçim yapıyor…', 'Hamlesini yazıyor…'],
  medium: ['Orta: yakın dizileri inceliyor…', 'Orta: SOS fırsatlarını kontrol ediyor…', 'Hamlesini seçiyor…'],
  hard: ['Zor: tahtadaki SOS olasılıklarını tarıyor…', 'Zor: rakibin fırsatlarını değerlendiriyor…', 'En uygun hamlesini belirliyor…'],
};

function loadGame(): GameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidGameState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function saveGame(): void {
  if (!game || onlineMode === 'playing') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  } catch {
    statusMessage = 'Oyun bu tarayıcıda kaydedilemedi.';
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char] ?? char);
}

async function showCurrentPageQr(): Promise<void> {
  if (isQrDialogOpening || app.querySelector('.qr-dialog')) return;
  isQrDialogOpening = true;
  try {
    const url = window.location.href;
    const image = await QRCode.toDataURL(url, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#252833', light: '#fffefa' },
    });
    const dialog = document.createElement('dialog');
    dialog.className = 'qr-dialog';
    dialog.setAttribute('aria-labelledby', 'qr-dialog-title');
    dialog.innerHTML = `<div class="qr-dialog-content">
      <button class="qr-dialog-close" type="button" aria-label="QR penceresini kapat">×</button>
      <p class="eyebrow">Mobilde aç</p>
      <h2 id="qr-dialog-title">Bu sayfayı telefonunda aç</h2>
      <p class="qr-dialog-help">Telefonunun kamerasıyla kodu tara.</p>
      <img class="qr-image" src="${image}" alt="${escapeHtml(url)} adresini açan QR kod" />
      <p class="qr-dialog-url">${escapeHtml(url)}</p>
    </div>`;
    app.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.querySelector<HTMLButtonElement>('.qr-dialog-close')?.addEventListener('click', () => dialog.close());
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('.qr-dialog-close')?.focus();
  } catch {
    const error = app.querySelector<HTMLElement>('#setup-error');
    if (error) error.textContent = 'QR kodu oluşturulamadı. Sayfa adresini kontrol edip yeniden dene.';
  } finally {
    isQrDialogOpening = false;
  }
}

function renderSetup(): void {
  const aiIndex = setup.aiOpponent ? setup.playerCount - 1 : -1;
  const previewSize = 12;
  const previewMarks = new Map<number, string>([
    [0 * previewSize + 5, 'O'], [0 * previewSize + 10, 'O'],
    [1 * previewSize + 1, 'S'], [1 * previewSize + 4, 'S'], [1 * previewSize + 7, 'O'], [1 * previewSize + 10, 'S'], [1 * previewSize + 11, 'O'],
    [2 * previewSize + 2, 'O'], [2 * previewSize + 5, 'S'], [2 * previewSize + 8, 'S'], [2 * previewSize + 10, 'O'], [2 * previewSize + 11, 'S'],
    [3 * previewSize + 2, 'S'], [3 * previewSize + 3, 'O'], [3 * previewSize + 4, 'S'], [3 * previewSize + 9, 'O'],
    [3 * previewSize + 10, 'S'],
    [4 * previewSize + 0, 'O'], [4 * previewSize + 4, 'S'], [4 * previewSize + 6, 'O'], [4 * previewSize + 9, 'O'],
    [5 * previewSize + 1, 'S'], [5 * previewSize + 3, 'S'], [5 * previewSize + 7, 'O'],
    [6 * previewSize + 2, 'O'], [6 * previewSize + 5, 'S'], [6 * previewSize + 10, 'O'],
    [7 * previewSize + 3, 'S'], [7 * previewSize + 8, 'O'],
    [8 * previewSize + 6, 'S'], [8 * previewSize + 7, 'O'], [8 * previewSize + 8, 'S'],
    [8 * previewSize + 10, 'S'],
    [9 * previewSize + 1, 'O'], [9 * previewSize + 2, 'S'], [9 * previewSize + 4, 'O'], [9 * previewSize + 10, 'S'],
    [10 * previewSize + 0, 'O'], [10 * previewSize + 2, 'S'], [10 * previewSize + 9, 'O'],
    [11 * previewSize + 1, 'S'], [11 * previewSize + 5, 'O'], [11 * previewSize + 8, 'S'],
  ]);
  const previewCells = Array.from({ length: previewSize * previewSize }, (_, index) => {
    const letter = previewMarks.get(index) ?? '';
    const mark = letter ? `preview-mark preview-mark-${letter.toLowerCase()}` : '';
    return `<i class="${mark}">${letter}</i>`;
  }).join('');
  const nameFields = Array.from({ length: setup.playerCount }, (_, index) => `
    <label class="field-label">${index === aiIndex ? 'Bilgisayar rakip' : `Oyuncu ${index + 1}`}
      <input class="text-input" ${index === aiIndex ? 'value="Defter Ustası" readonly aria-label="Yapay zekâ rakibi"' : `name="player-${index}" maxlength="18" value="${escapeHtml(playerNames[index] ?? `Oyuncu ${index + 1}`)}" autocomplete="off"`} />
    </label>`).join('');
  const isCustom = setup.preset === 'custom';
  app.innerHTML = shell(`
    <section class="online-entry panel" aria-label="Çevrim içi oyun">
      <div><p class="eyebrow">Arkadaşlarınla oyna</p><h2>Çevrim içi SOS masası</h2><p>Bekleyen oyuncuları gör, davet gönder veya hızlı eşleşmeye katıl. İstersen tek dokunuşla yapay zekâya karşı oyna.</p></div>
      <button class="primary-button" type="button" data-action="open-online">Lobiye gir <span aria-hidden="true">→</span></button>
    </section>
    <section class="setup-layout" aria-labelledby="page-title">
      <div class="setup-card panel">
        <p class="eyebrow">Kalemini kap, sıranı bekle</p>
        <h1 id="page-title">Defterde bir SOS<br />kapışması.</h1>
        <p class="lead">S veya O yaz, yan yana SOS’lar oluştur ve en yüksek skora ulaş. SOS yaptığında sıra yine sende.</p>
        <div class="section-heading"><h2>Kimler oynuyor?</h2><small>2–4 oyuncu</small></div>
        <div class="segmented" role="group" aria-label="Oyuncu sayısı">
          ${[2, 3, 4].map((count) => `<button class="segment-button" type="button" data-players="${count}" aria-pressed="${setup.playerCount === count}">${count} oyuncu</button>`).join('')}
        </div>
        <label class="ai-toggle">
          <input type="checkbox" name="ai-opponent" ${setup.aiOpponent ? 'checked' : ''} />
          <span class="ai-toggle-copy"><strong>AI rakip ekle</strong><small>İnsan oyunculardan biri yerine bilgisayara karşı oyna.</small></span>
          <span class="ai-toggle-switch" aria-hidden="true"></span>
        </label>
        <div class="ai-difficulty" ${setup.aiOpponent ? '' : 'hidden'}>
          <div class="ai-difficulty-heading"><strong>AI seviyesi</strong><small>İstediğin zorluğu seç</small></div>
          <div class="ai-difficulty-options" role="group" aria-label="AI zorluk seviyesi">
            ${[
              { id: 'easy', title: 'Kolay', caption: 'Rahat' },
              { id: 'medium', title: 'Orta', caption: 'Dengeli' },
              { id: 'hard', title: 'Zor', caption: 'Taktiksel' },
            ].map((level) => `<button class="ai-difficulty-button" type="button" data-ai-difficulty="${level.id}" aria-pressed="${setup.aiDifficulty === level.id}"><strong>${level.title}</strong><span>${level.caption}</span></button>`).join('')}
          </div>
        </div>
        <div class="player-fields">${nameFields}</div>
        <div class="section-heading"><h2>Defter boyutu</h2><small>3×3 ile 20×20 arası</small></div>
        <div class="size-options" role="group" aria-label="Tahta boyutu">
          ${[
            { id: 'small', rows: 6, cols: 6, title: '6 × 6', caption: 'Kısa oyun' },
            { id: 'medium', rows: 10, cols: 10, title: '10 × 10', caption: 'Klasik' },
            { id: 'notebook', rows: 20, cols: 20, title: 'Defter', caption: '20 × 20' },
            { id: 'custom', rows: setup.rows, cols: setup.cols, title: 'Özel', caption: 'Kendin seç' },
          ].map((size) => `<button class="size-option" type="button" data-size="${size.id}" aria-pressed="${setup.preset === size.id}"><strong>${size.title}</strong><span>${size.caption}</span></button>`).join('')}
        </div>
        <div class="custom-size" ${isCustom ? '' : 'hidden'}>
          <label class="field-label">Satır
            <input class="number-input" name="rows" type="number" min="3" max="20" value="${setup.rows}" />
          </label>
          <label class="field-label">Sütun
            <input class="number-input" name="cols" type="number" min="3" max="20" value="${setup.cols}" />
          </label>
        </div>
        <div class="section-heading"><h2>Defter kâğıdı</h2><small>Görünümü seç</small></div>
        <div class="paper-options" role="group" aria-label="Defter kâğıdı görünümü">
          ${[
            { id: 'classic', title: 'Klasik', caption: 'Morumsu kareler' },
            { id: 'red-margin', title: 'Kenar çizgili', caption: 'Kırmızı marj' },
            { id: 'soft-green', title: 'Mint', caption: 'Yeşil ton' },
            { id: 'warm-paper', title: 'Krem', caption: 'Sıcak kâğıt' },
          ].map((paper) => `<button class="paper-option" type="button" data-paper-style="${paper.id}" aria-pressed="${setup.paperStyle === paper.id}"><span class="paper-swatch paper-swatch-${paper.id}" aria-hidden="true"></span><strong>${paper.title}</strong><small>${paper.caption}</small></button>`).join('')}
        </div>
        <p class="size-help">Defter seçeneği ekrana uyum sağlar; geniş tahtayı kaydırarak oynayabilirsin.</p>
        <p class="error-note" id="setup-error" role="alert"></p>
        <button class="primary-button" type="button" data-action="start">Oyunu başlat <span aria-hidden="true">→</span></button>
      </div>
      <aside class="preview-card panel" aria-label="Oyun önizlemesi">
        <div class="preview-content"><p class="preview-title">Her kare yeni bir ihtimal.</p><p class="preview-copy">Sıranı al, harfini seç ve çizgiler arasında SOS’ları yakala.</p>
          <div class="rule-note"><span aria-hidden="true">✳</span><span><b>S–O–S</b> yaptın mı? Bir puan al ve bir hamle daha oyna.</span></div>
        </div>
        <div class="preview-board" style="--preview-size:${previewSize}" role="img" aria-label="S ve O harfleriyle oynanmış örnek SOS tahtası">
          ${previewCells}
          <svg class="preview-sos-lines" viewBox="0 0 12 12" preserveAspectRatio="none" aria-hidden="true">
            <path class="preview-ink-s" d="M 2.5 3.5 Q 3.45 3.43 4.5 3.52 M 10.5 1.5 Q 10.43 2.5 10.52 3.5" />
            <path class="preview-ink-o" d="M 6.5 8.5 Q 7.45 8.43 8.5 8.52 M 1.5 5.5 Q 2.45 6.45 3.5 7.5" />
          </svg>
        </div>
      </aside>
    </section>`, false, false, true);

  app.querySelector<HTMLButtonElement>('[data-action="open-online"]')?.addEventListener('click', () => { void openOnline(); });
  app.querySelector<HTMLButtonElement>('[data-action="show-current-qr"]')?.addEventListener('click', () => { void showCurrentPageQr(); });

  app.querySelectorAll<HTMLButtonElement>('[data-players]').forEach((button) => {
    button.addEventListener('click', () => {
      setup.playerCount = Number(button.dataset.players);
      renderSetup();
    });
  });
  app.querySelector<HTMLInputElement>('[name="ai-opponent"]')?.addEventListener('change', (event) => {
    setup.aiOpponent = (event.currentTarget as HTMLInputElement).checked;
    renderSetup();
  });
  app.querySelectorAll<HTMLButtonElement>('[data-ai-difficulty]').forEach((button) => {
    button.addEventListener('click', () => {
      setup.aiDifficulty = button.dataset.aiDifficulty as AIDifficulty;
      renderSetup();
    });
  });
  app.querySelectorAll<HTMLButtonElement>('[data-paper-style]').forEach((button) => {
    button.addEventListener('click', () => {
      setup.paperStyle = button.dataset.paperStyle as PaperStyle;
      renderSetup();
    });
  });
  app.querySelectorAll<HTMLButtonElement>('[data-size]').forEach((button) => {
    button.addEventListener('click', () => {
      setup.preset = button.dataset.size ?? 'notebook';
      if (setup.preset === 'small') setup.rows = setup.cols = 6;
      if (setup.preset === 'medium') setup.rows = setup.cols = 10;
      if (setup.preset === 'notebook') setup.rows = setup.cols = 20;
      renderSetup();
    });
  });
  app.querySelectorAll<HTMLInputElement>('.player-fields input').forEach((input) => {
    if (input.name.startsWith('player-')) {
      input.addEventListener('input', () => { playerNames[Number(input.name.split('-')[1])] = input.value; });
    }
  });
  app.querySelector<HTMLInputElement>('[name="rows"]')?.addEventListener('input', (event) => {
    setup.rows = Number((event.currentTarget as HTMLInputElement).value);
  });
  app.querySelector<HTMLInputElement>('[name="cols"]')?.addEventListener('input', (event) => {
    setup.cols = Number((event.currentTarget as HTMLInputElement).value);
  });
  app.querySelector<HTMLButtonElement>('[data-action="start"]')?.addEventListener('click', () => {
    const error = app.querySelector<HTMLElement>('#setup-error');
    try {
      const names = playerNames.slice(0, setup.playerCount);
      const aiPlayerIndexes = setup.aiOpponent ? [setup.playerCount - 1] : [];
      if (setup.aiOpponent) names[setup.playerCount - 1] = 'Defter Ustası';
      game = createGame(setup.rows, setup.cols, names, aiPlayerIndexes, setup.aiDifficulty, setup.paperStyle);
      selectedCell = null;
      moveToAnimate = null;
      statusMessage = '';
      if (aiTimer !== null) window.clearTimeout(aiTimer);
      aiTimer = null;
      saveGame();
      renderGame();
      scheduleAiMove();
    } catch (reason) {
      if (error) error.textContent = reason instanceof Error ? reason.message : 'Oyun başlatılamadı.';
    }
  });
}

function ensureOnlineClient(): OnlineClient {
  if (onlineClient) return onlineClient;
  onlineClient = new OnlineClient();
  const socket = onlineClient.socket;
  socket.on('connect', () => {
    onlineConnected = true;
    onlineStatus = '';
    const savedRoomId = onlineRoom?.id ?? localStorage.getItem(ONLINE_ROOM_KEY);
    if (pendingInviteToken) {
      socket.emit('invite:join-link', { token: pendingInviteToken });
      pendingInviteToken = null;
    } else if (savedRoomId) {
      socket.emit('room:resume', { roomId: savedRoomId });
    }
    if (onlineMode === 'lobby') renderOnline();
    if (onlineMode === 'playing') renderGame();
  });
  socket.on('disconnect', () => {
    onlineConnected = false;
    onlineStatus = 'Bağlantı kesildi. Sunucuya yeniden bağlanılıyor…';
    if (onlineMode === 'playing') renderGame();
    else if (onlineMode !== 'setup' && onlineMode !== 'profile') renderOnline();
  });
  socket.on('connect_error', () => {
    onlineConnected = false;
    onlineStatus = 'Çevrim içi sunucuya bağlanılamadı. Sunucu adresini veya ağ bağlantını kontrol et.';
    if (onlineMode !== 'setup') renderOnline();
  });
  socket.on('presence:list', (players) => {
    onlinePlayers = players;
    if (onlineMode === 'lobby') renderOnline();
  });
  socket.on('invite:received', (invite) => {
    if (!onlineInvites.some((item) => item.id === invite.id)) onlineInvites = [invite, ...onlineInvites];
    if (onlineMode === 'lobby' || onlineMode === 'room') renderOnline();
  });
  socket.on('invite:updated', ({ inviteId, status, expiresAt, toPlayerId, toName }) => {
    if (status !== 'pending') onlineInvites = onlineInvites.filter((invite) => invite.id !== inviteId);
    if (status === 'pending' && expiresAt && toPlayerId && toName) {
      outgoingInvites = [...outgoingInvites.filter((invite) => invite.id !== inviteId), { id: inviteId, toPlayerId, toName, expiresAt }];
    } else if (status !== 'pending') outgoingInvites = outgoingInvites.filter((invite) => invite.id !== inviteId);
    onlineStatus = status === 'accepted' ? 'Davet kabul edildi; oda açılıyor.' : '';
    if (onlineMode === 'lobby' || onlineMode === 'room') renderOnline();
  });
  socket.on('invite:link-created', ({ token, expiresAt }) => {
    const url = new URL(location.href);
    url.hash = `invite=${encodeURIComponent(token)}`;
    onlineInviteLink = url.toString();
    onlineStatus = `Davet bağlantısı ${new Date(expiresAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} saatine kadar geçerli.`;
    renderOnline();
  });
  socket.on('matchmaking:status', ({ status }) => {
    onlineSearching = status === 'searching';
    onlineStatus = onlineSearching ? 'Oyuncu aranıyor… Aramayı sürdürürken AI seçeneğini kullanabilirsin.' : '';
    if (onlineMode === 'lobby') renderOnline();
  });
  socket.on('matchmaking:matched', () => {
    onlineSearching = false;
    onlineStatus = 'Eşleşme bulundu.';
  });
  socket.on('room:joined', ({ roomId }) => localStorage.setItem(ONLINE_ROOM_KEY, roomId));
  socket.on('room:left', () => {
    onlineRoom = null;
    onlineInviteLink = null;
    game = null;
    localStorage.removeItem(ONLINE_ROOM_KEY);
    onlineMode = 'lobby';
    onlineStatus = 'Odadan ayrıldın.';
    renderOnline();
  });
  socket.on('room:state', (room) => {
    if (onlineRoom?.id !== room.id) onlineInviteLink = null;
    onlineRoom = room;
    localStorage.setItem(ONLINE_ROOM_KEY, room.id);
    onlineMovePending = false;
    onlineStatus = '';
    if (room.game) game = room.game;
    if (room.status === 'playing' || room.status === 'finished') {
      onlineMode = 'playing';
      selectedCell = null;
      isGameMenuOpen = false;
      renderGame();
    } else {
      onlineMode = 'room';
      renderOnline();
    }
  });
  socket.on('session:restored', ({ room }) => {
    onlineRoom = room;
    if (room.game) game = room.game;
  });
  socket.on('room:closed', ({ message }) => {
    onlineRoom = null;
    onlineInviteLink = null;
    game = null;
    onlineMovePending = false;
    localStorage.removeItem(ONLINE_ROOM_KEY);
    onlineMode = 'lobby';
    onlineStatus = message;
    renderOnline();
  });
  socket.on('room:error', ({ message }) => {
    onlineMovePending = false;
    onlineStatus = message;
    if (onlineMode === 'playing') renderGame();
    else if (onlineMode !== 'setup' && onlineMode !== 'profile') renderOnline();
  });
  return onlineClient;
}

async function openOnline(): Promise<void> {
  onlineMode = 'profile';
  onlineStatus = '';
  renderOnline();
  try {
    const client = ensureOnlineClient();
    const session = await client.loadSession();
    if (session) {
      onlineProfile = session;
      onlineMode = 'lobby';
      client.connect();
      renderOnline();
    }
  } catch (error) {
    onlineStatus = error instanceof Error ? error.message : 'Çevrim içi sunucuya ulaşılamadı.';
    renderOnline();
  }
}

function settingsControls(settings: RoomSettings, disabled = false): string {
  return `<div class="online-settings">
    <label>Tahta<select name="online-size" ${disabled ? 'disabled' : ''}>${[
      { rows: 6, cols: 6, label: '6 × 6' }, { rows: 10, cols: 10, label: '10 × 10' }, { rows: 20, cols: 20, label: '20 × 20' },
    ].map((item) => `<option value="${item.rows}" ${settings.rows === item.rows && settings.cols === item.cols ? 'selected' : ''}>${item.label}</option>`).join('')}</select></label>
    <label>Kâğıt<select name="online-paper" ${disabled ? 'disabled' : ''}>${[
      ['classic', 'Klasik'], ['red-margin', 'Kenar çizgili'], ['soft-green', 'Mint'], ['warm-paper', 'Krem'],
    ].map(([value, label]) => `<option value="${value}" ${settings.paperStyle === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
  </div>`;
}

function bindOnlineSettings(): void {
  const apply = (): void => {
    const room = onlineRoom;
    const size = app.querySelector<HTMLSelectElement>('[name="online-size"]');
    const paper = app.querySelector<HTMLSelectElement>('[name="online-paper"]');
    if (size) onlineSettings = { ...onlineSettings, rows: Number(size.value), cols: Number(size.value) };
    if (paper) onlineSettings = { ...onlineSettings, paperStyle: paper.value as PaperStyle };
    if (room && room.hostId === onlineProfile?.id && room.status === 'waiting') {
      onlineClient?.socket.emit('room:settings', { roomId: room.id, settings: onlineSettings });
    }
  };
  app.querySelector<HTMLSelectElement>('[name="online-size"]')?.addEventListener('change', apply);
  app.querySelector<HTMLSelectElement>('[name="online-paper"]')?.addEventListener('change', apply);
}

function startOnlineAiGame(): void {
  if (onlineSearching) onlineClient?.socket.emit('matchmaking:leave');
  onlineClient?.socket.emit('presence:set', { available: false });
  const playerName = onlineProfile?.name ?? 'Oyuncu';
  setup.rows = onlineSettings.rows;
  setup.cols = onlineSettings.cols;
  setup.aiOpponent = true;
  setup.playerCount = 2;
  setup.paperStyle = onlineSettings.paperStyle;
  playerNames[0] = playerName;
  playerNames[1] = 'Defter Ustası';
  game = createGame(onlineSettings.rows, onlineSettings.cols, [playerName, 'Defter Ustası'], [1], 'medium', onlineSettings.paperStyle);
  onlineMode = 'setup';
  selectedCell = null;
  statusMessage = '';
  saveGame();
  renderGame();
  scheduleAiMove();
}

function renderOnline(): void {
  if (onlineMode === 'profile') {
    app.innerHTML = shell(`<section class="online-page panel">
      <button class="text-action" type="button" data-online-action="back">← Ana menü</button>
      <p class="eyebrow">Çevrim içi oyun</p><h1>Oyuncu adını belirle.</h1>
      <p class="online-lead">Hesap açmadan konuk olarak katıl. Oturum çerezi tarayıcıda korunur; adın ve oyuncu kimliğin oyun odaları dışında paylaşılmaz.</p>
      <form class="online-profile-form"><label class="field-label">Oyuncu adı<input class="text-input" name="online-name" maxlength="18" required autocomplete="nickname" value="${escapeHtml(onlineProfile?.name ?? playerNames[0] ?? '')}" /></label>
      <button class="primary-button" type="submit">Lobiye devam et</button></form>
      <p class="online-status" role="status">${escapeHtml(onlineStatus || 'Çevrim içi oynamak için sunucu bağlantısı gerekir.')}</p>
    </section>`);
    app.querySelector<HTMLButtonElement>('[data-online-action="back"]')?.addEventListener('click', () => { onlineMode = 'setup'; renderSetup(); });
    app.querySelector<HTMLFormElement>('.online-profile-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = app.querySelector<HTMLInputElement>('[name="online-name"]');
      const name = input?.value.trim() ?? '';
      if (!name || name.length > 18) { onlineStatus = 'Oyuncu adı 1–18 karakter olmalı.'; renderOnline(); return; }
      void ensureOnlineClient().createSession(name).then((session) => {
        onlineProfile = session;
        playerNames[0] = session.name;
        onlineMode = 'lobby';
        ensureOnlineClient().connect();
        renderOnline();
      }).catch((error: unknown) => {
        onlineStatus = error instanceof Error ? error.message : 'Oturum oluşturulamadı.';
        renderOnline();
      });
    });
    return;
  }

  if (onlineMode === 'room' && onlineRoom) {
    const room = onlineRoom;
    const isHost = room.hostId === onlineProfile?.id;
    const everyoneReady = room.members.length >= 2 && room.members.every((member) => member.ready && member.connected);
    const roomOutgoingCards = outgoingInvites.map((invite) => `<div class="invite-card"><div><strong>${escapeHtml(invite.toName)}</strong><small>Davet yanıtı bekleniyor</small></div><div class="invite-actions"><button class="secondary-button" type="button" data-online-action="cancel-invite" data-invite-id="${invite.id}">İptal et</button></div></div>`).join('');
    app.innerHTML = shell(`<section class="online-page panel room-page">
      <button class="text-action" type="button" data-online-action="lobby">← Lobi</button>
      <p class="eyebrow">Bekleme odası</p><h1>Oyuncular masada.</h1>
      <p class="online-lead">${isHost ? 'Davet bağlantısını paylaş; oyun tüm oyuncular hazır olduğunda başlayabilir.' : 'Oda sahibi oyunu başlatmadan önce hazır durumunu seç.'}</p>
      <div class="room-member-list">${room.members.map((member, index) => `<div class="room-member"><span class="member-index">${index + 1}</span><div><strong>${escapeHtml(member.name)}${member.id === room.hostId ? ' · Oda sahibi' : ''}</strong><small>${member.connected ? member.ready ? 'Hazır' : 'Bekliyor' : 'Yeniden bağlanıyor…'}</small></div><span class="member-dot ${member.connected ? 'is-online' : ''}" aria-label="${member.connected ? 'Çevrim içi' : 'Bağlantı yok'}"></span></div>`).join('')}
      ${Array.from({ length: Math.max(0, 4 - room.members.length) }, () => '<div class="room-member room-member-empty"><span class="member-index">＋</span><div><strong>Boş koltuk</strong><small>Davet bekleniyor</small></div></div>').join('')}</div>
      ${settingsControls(room.settings, !isHost)}
      <div class="online-actions">${isHost ? `<button class="secondary-button" type="button" data-online-action="create-link">Davet bağlantısı oluştur</button><button class="primary-button" type="button" data-online-action="start-room" ${everyoneReady ? '' : 'disabled'}>Oyunu başlat</button>` : `<button class="primary-button" type="button" data-online-action="ready" data-ready="${!room.members.find((member) => member.id === onlineProfile?.id)?.ready}">${room.members.find((member) => member.id === onlineProfile?.id)?.ready ? 'Hazır durumunu kaldır' : 'Hazırım'}</button>`}<button class="text-action" type="button" data-online-action="leave-room">Odadan ayrıl</button></div>
      ${roomOutgoingCards ? `<section class="room-invites"><h2>Gönderilen davetler</h2>${roomOutgoingCards}</section>` : ''}
      ${onlineInviteLink ? `<div class="invite-link-output"><input class="text-input" aria-label="Davet bağlantısı" readonly value="${escapeHtml(onlineInviteLink)}" /><button class="secondary-button" type="button" data-online-action="copy-link">Kopyala</button></div>` : ''}
      <p class="online-status" role="status">${escapeHtml(onlineStatus || (everyoneReady ? 'Herkes hazır.' : `${room.members.length}/4 oyuncu · ${room.members.length < 2 ? 'Bir oyuncu daha davet et.' : 'Oyuncuların hazır olmasını bekliyor.'}`))}</p>
    </section>`);
    bindOnlineSettings();
    bindOnlineActions();
    return;
  }

  const players = onlinePlayers.filter((player) => player.id !== onlineProfile?.id);
  const inviteCards = onlineInvites.map((invite) => `<div class="invite-card"><div><strong>${escapeHtml(invite.fromName)}</strong><small>Seni bir SOS odasına çağırıyor</small></div><div class="invite-actions"><button class="secondary-button" type="button" data-online-action="decline" data-invite-id="${invite.id}">Reddet</button><button class="primary-button" type="button" data-online-action="accept" data-invite-id="${invite.id}">Kabul et</button></div></div>`).join('');
  const outgoingCards = outgoingInvites.map((invite) => `<div class="invite-card"><div><strong>${escapeHtml(invite.toName)}</strong><small>Davet yanıtı bekleniyor</small></div><div class="invite-actions"><button class="secondary-button" type="button" data-online-action="cancel-invite" data-invite-id="${invite.id}">İptal et</button></div></div>`).join('');
  app.innerHTML = shell(`<section class="online-page panel lobby-page">
    <button class="text-action" type="button" data-online-action="back">← Ana menü</button>
    <div class="lobby-heading"><div><p class="eyebrow">Çevrim içi lobi</p><h1>Selam, ${escapeHtml(onlineProfile?.name ?? 'oyuncu')}.</h1><p class="online-lead">${onlineConnected ? 'Bir oyun yolu seç veya bekleyen oyunculara göz at.' : 'Sunucu bağlantısı bekleniyor…'}</p></div><span class="connection-pill ${onlineConnected ? 'is-online' : ''}">${onlineConnected ? 'Bağlı' : 'Bağlanıyor'}</span></div>
    <div class="lobby-grid">
      <section class="lobby-card"><div class="lobby-card-heading"><div><h2>Hızlı eşleşme</h2><p>Benzer ayarlarla bekleyen oyuncuyu bul.</p></div></div>
        ${settingsControls(onlineSettings)}
        <div class="online-actions"><button class="primary-button" type="button" data-online-action="match" ${!onlineConnected || onlineSearching ? 'disabled' : ''}>${onlineSearching ? 'Oyuncu aranıyor…' : 'Eşleşme ara'}</button><button class="secondary-button" type="button" data-online-action="ai">AI ile oyna</button>${onlineSearching ? '<button class="text-action" type="button" data-online-action="cancel-match">Aramayı durdur</button>' : ''}</div>
      </section>
      <section class="lobby-card"><div class="lobby-card-heading"><div><h2>Bekleyen oyuncular</h2><p>Yalnızca oynamaya açık kişiler görünür.</p></div><label class="visibility-toggle"><input type="checkbox" name="online-visible" ${onlineVisible ? 'checked' : ''} ${!onlineConnected ? 'disabled' : ''} /><span>Listede görün</span></label></div>
        <div class="waiting-player-list">${players.length ? players.map((player) => `<div class="waiting-player"><span class="member-dot is-online"></span><div><strong>${escapeHtml(player.name)}</strong><small>Oynamaya açık</small></div><button class="secondary-button" type="button" data-online-action="invite" data-player-id="${player.id}" ${!onlineConnected ? 'disabled' : ''}>Davet et</button></div>`).join('') : '<p class="empty-state">Şu anda bekleyen oyuncu yok. Hızlı eşleşmeyi dene veya davet bağlantısı oluştur.</p>'}</div>
        <button class="text-action" type="button" data-online-action="create-link" ${!onlineConnected ? 'disabled' : ''}>Özel davet bağlantısı oluştur</button>${onlineInviteLink ? `<div class="invite-link-output"><input class="text-input" aria-label="Davet bağlantısı" readonly value="${escapeHtml(onlineInviteLink)}" /><button class="secondary-button" type="button" data-online-action="copy-link">Kopyala</button></div>` : ''}
      </section>
    </div>
    ${inviteCards ? `<section class="lobby-card invite-inbox"><div class="lobby-card-heading"><div><h2>Gelen davetler</h2><p>Bir davet kabul edildiğinde bekleme odasına geçersin.</p></div></div>${inviteCards}</section>` : ''}
    ${outgoingCards ? `<section class="lobby-card invite-inbox"><div class="lobby-card-heading"><div><h2>Gönderilen davetler</h2><p>Yanıt gelmeden önce isteği iptal edebilirsin.</p></div></div>${outgoingCards}</section>` : ''}
    <p class="online-status" role="status">${escapeHtml(onlineStatus || (onlineSearching ? 'Oyuncu aranıyor…' : ''))}</p>
  </section>`);
  bindOnlineSettings();
  app.querySelector<HTMLInputElement>('[name="online-visible"]')?.addEventListener('change', (event) => {
    onlineVisible = (event.currentTarget as HTMLInputElement).checked;
    onlineClient?.socket.emit('presence:set', { available: onlineVisible });
  });
  bindOnlineActions();
}

function bindOnlineActions(): void {
  app.querySelectorAll<HTMLButtonElement>('[data-online-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.onlineAction;
      const socket = onlineClient?.socket;
      if (action === 'back') { onlineMode = 'setup'; renderSetup(); }
      else if (action === 'lobby' && onlineRoom) socket?.emit('room:leave', { roomId: onlineRoom.id });
      else if (action === 'lobby') { onlineMode = 'lobby'; renderOnline(); }
      else if (action === 'match') {
        onlineVisible = false;
        socket?.emit('presence:set', { available: false });
        socket?.emit('matchmaking:join', { settings: onlineSettings });
      }
      else if (action === 'cancel-match') socket?.emit('matchmaking:leave');
      else if (action === 'ai') startOnlineAiGame();
      else if (action === 'invite') {
        const toPlayerId = button.dataset.playerId;
        onlineVisible = false;
        if (toPlayerId) socket?.emit('invite:send', { toPlayerId, settings: onlineSettings });
        onlineStatus = 'Davet gönderildi.';
        renderOnline();
      } else if (action === 'accept' && button.dataset.inviteId) socket?.emit('invite:accept', { inviteId: button.dataset.inviteId });
      else if (action === 'decline' && button.dataset.inviteId) socket?.emit('invite:decline', { inviteId: button.dataset.inviteId });
      else if (action === 'cancel-invite' && button.dataset.inviteId) socket?.emit('invite:cancel', { inviteId: button.dataset.inviteId });
      else if (action === 'create-link') {
        onlineVisible = false;
        socket?.emit('presence:set', { available: false });
        socket?.emit('invite:create-link', { settings: onlineRoom?.settings ?? onlineSettings });
      } else if (action === 'copy-link' && onlineInviteLink) {
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(onlineInviteLink).then(() => {
            onlineStatus = 'Davet bağlantısı panoya kopyalandı.';
            renderOnline();
          }).catch(() => { onlineStatus = 'Bağlantı alanından metni seçip kopyala.'; renderOnline(); });
        } else {
          onlineStatus = 'Bağlantı alanından metni seçip kopyala.';
          renderOnline();
        }
      }
      else if (action === 'ready' && onlineRoom) {
        socket?.emit('room:ready', { roomId: onlineRoom.id, ready: button.dataset.ready === 'true' });
      } else if (action === 'start-room' && onlineRoom) socket?.emit('room:start', { roomId: onlineRoom.id });
      else if (action === 'leave-room' && onlineRoom) socket?.emit('room:leave', { roomId: onlineRoom.id });
    });
  });
}

function fitBoard(): void {
  if (!game) return;
  const board = app.querySelector<HTMLElement>('.board');
  const frame = app.querySelector<HTMLElement>('.board-scroll');
  const paper = app.querySelector<HTMLElement>('.board-panel');
  if (!board || !frame || !paper) return;

  const availableWidth = Math.max(0, frame.clientWidth - 4);
  const maxBoardHeight = Math.min(window.innerHeight * (onlineMode === 'playing' ? 0.58 : window.innerWidth <= 560 ? 0.52 : 0.66), 720);
  const cellSize = Math.max(1, Math.floor(Math.min(availableWidth / game.cols, maxBoardHeight / game.rows, 46)));
  board.style.setProperty('--cell-size', `${cellSize}px`);
  paper.style.setProperty('--notebook-grid-size', `${cellSize}px`);

  const boardRect = board.getBoundingClientRect();
  const paperRect = paper.getBoundingClientRect();
  const boardBorder = Number.parseFloat(window.getComputedStyle(board).borderLeftWidth) || 0;
  paper.style.setProperty('--grid-origin-x', `${boardRect.left - paperRect.left - paper.clientLeft + boardBorder}px`);
  paper.style.setProperty('--grid-origin-y', `${boardRect.top - paperRect.top - paper.clientTop + boardBorder}px`);
  const shellElement = app.querySelector<HTMLElement>('.app-shell-game');
  shellElement?.style.setProperty('--notebook-grid-size', `${cellSize}px`);
  shellElement?.style.setProperty('--notebook-grid-origin-x', `${boardRect.left + boardBorder}px`);
  shellElement?.style.setProperty('--notebook-grid-origin-y', `${boardRect.top + boardBorder}px`);
}

function renderGame(): void {
  if (!game) return renderSetup();
  const isOnlineGame = onlineMode === 'playing' && Boolean(onlineRoom);
  const activePlayer = game.players[game.currentPlayerIndex];
  const isOnlineTurn = !isOnlineGame || activePlayer.id === onlineProfile?.id;
  const lastMove = game.moves.at(-1);
  const firstEmptyIndex = game.cells.findIndex((cell) => cell === null);
  const recentlyScored = new Set((lastMove?.scoredLines ?? []).flat().map(({ row, col }) => `${row}:${col}`));
  const completedLines = game.moves.flatMap((move) => move.scoredLines.map((line) => ({ line, letter: move.letter })));
  const scoreLineMarkup = completedLines.map(({ line, letter }) => {
    const x1 = line[0].col + 0.5;
    const y1 = line[0].row + 0.5;
    const x2 = line[2].col + 0.5;
    const y2 = line[2].row + 0.5;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    const wobble = 0.025;
    const controlX = (x1 + x2) / 2 - (dy / length) * wobble;
    const controlY = (y1 + y2) / 2 + (dx / length) * wobble;
    return `<path class="sos-line ink-${letter.toLowerCase()}" d="M ${x1} ${y1} Q ${controlX} ${controlY} ${x2} ${y2}" />`;
  }).join('');
  const scoreLinesSvg = completedLines.length > 0
    ? `<svg class="sos-lines" viewBox="0 0 ${game.cols} ${game.rows}" preserveAspectRatio="none" aria-hidden="true">${scoreLineMarkup}</svg>`
    : '';
  const ownerIndexes = new Map(game.players.map((player, index) => [player.id, index + 1]));
  const strokesByCell = new Map(game.moves.filter((move) => move.stroke).map((move) => [move.row * game!.cols + move.col, move.stroke!]));
  const cells = game.cells.map((cell, index) => {
    const row = Math.floor(index / game!.cols);
    const col = index % game!.cols;
    const isSelected = selectedCell?.row === row && selectedCell.col === col;
    const isLast = lastMove?.row === row && lastMove.col === col;
    const isWriting = isLast && moveToAnimate === game!.moves.length;
    const classes = ['cell', isSelected ? 'selected' : '', isLast ? 'last-move' : '', isWriting ? 'writing' : '', recentlyScored.has(`${row}:${col}`) ? 'scored' : ''].filter(Boolean).join(' ');
    const label = cell ? `Satır ${row + 1}, sütun ${col + 1}: ${cell.letter}, ${game!.players[ownerIndexes.get(cell.playerId)! - 1].name}` : `Satır ${row + 1}, sütun ${col + 1}: boş`;
    const stroke = strokesByCell.get(index);
    const letterMarkup = stroke
      ? `<svg class="cell-handwriting ink-${cell?.letter.toLowerCase()}" viewBox="0 0 1 1" aria-hidden="true"><path d="${stroke.map((point, pointIndex) => `${pointIndex === 0 ? 'M' : 'L'} ${point.x.toFixed(3)} ${point.y.toFixed(3)}`).join(' ')}" /></svg>`
      : cell ? `<span class="cell-letter ink-${cell.letter.toLowerCase()}" aria-hidden="true">${cell.letter}</span>` : '';
    return `<button class="${classes}" type="button" role="gridcell" tabindex="${isSelected || (!selectedCell && index === firstEmptyIndex) ? 0 : -1}" data-row="${row}" data-col="${col}" aria-label="${escapeHtml(label)}" aria-selected="${isSelected}" ${cell || game!.phase === 'finished' || game!.players[game!.currentPlayerIndex].isAI || (isOnlineGame && (!isOnlineTurn || !onlineConnected || onlineMovePending)) ? 'disabled' : ''}>
      ${cell ? `${letterMarkup}<span class="cell-owner owner-${ownerIndexes.get(cell.playerId)}" aria-hidden="true"></span>` : ''}
    </button>`;
  }).join('');
  const winner = getWinner(game);
  const leadText = game.phase === 'finished'
    ? (winner ? `${winner.name} kazandı!` : 'Oyun berabere bitti.')
    : activePlayer.isAI ? 'Defter Ustası düşünüyor' : `${activePlayer.name} oynuyor`;
  const turnText = game.phase === 'finished'
    ? 'Tahta tamamlandı. Yeni bir oyun başlatabilirsin.'
    : activePlayer.isAI
      ? 'Rakip hamlesini hazırlıyor.'
    : selectedCell
      ? `Satır ${selectedCell.row + 1}, sütun ${selectedCell.col + 1} seçildi. Harfini belirle.`
      : `${activeLetter} aktif · Dokunarak yerleştir veya karede S/O çiz.`;
  const moveCount = game.moves.length;
  const canChooseLetter = game.phase === 'playing' && !activePlayer.isAI && isOnlineTurn && (!isOnlineGame || (onlineConnected && !onlineMovePending));
  const letterPrompt = selectedCell
    ? `Satır ${selectedCell.row + 1}, sütun ${selectedCell.col + 1} seçili`
    : game.phase === 'finished'
      ? 'Yeni oyun başlatarak devam edebilirsin'
      : activePlayer.isAI
        ? 'Rakip hamle yapıyor'
          : isOnlineGame ? `Dokun: ${activeLetter} · Sıra: ${activePlayer.name}`
            : `Dokun: ${activeLetter} · S/O çizmek için karede basılı tutup sürükle`;

  app.innerHTML = shell(`
    <section class="${isOnlineGame ? 'online-game-view' : ''}" aria-labelledby="game-title">
      <div class="game-header">
        <div><p class="eyebrow">${isOnlineGame ? `${onlineConnected ? 'Çevrim içi' : 'Yeniden bağlanıyor'} · ` : ''}${game.rows} × ${game.cols} kare · ${moveCount} hamle</p><h1 id="game-title">${isOnlineGame ? 'SOS masası' : 'Oyun tahtası'}</h1></div>
        <div class="game-actions"><button class="fullscreen-button" type="button" data-action="fullscreen" aria-pressed="${isFullscreen}" aria-label="${isFullscreen ? 'Tam ekrandan çık' : 'Tam ekrana geç'}">${isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}</button><button class="game-menu-button" type="button" data-action="open-menu" aria-label="Oyun menüsünü aç" aria-expanded="${isGameMenuOpen}"><span aria-hidden="true">☰</span></button></div>
      </div>
      <div class="game-layout">
        <aside class="sidebar panel" aria-label="Oyuncu skorları">
          <h2 class="sidebar-title">Skor tablosu</h2>
          <div class="player-list">${game.players.map((player, index) => `<div class="player-card ${index === game!.currentPlayerIndex && game!.phase === 'playing' ? 'active' : ''}" aria-current="${index === game!.currentPlayerIndex && game!.phase === 'playing' ? 'step' : 'false'}">
            <div class="player-name-wrap"><div class="player-name">${escapeHtml(player.name)}</div><div class="player-turn">${player.isAI ? `AI · ${aiDifficultyLabels[player.aiDifficulty ?? 'medium']}` : index === game!.currentPlayerIndex && game!.phase === 'playing' ? 'Sıra sende' : `${index + 1}. oyuncu`}</div></div><div class="player-score" aria-label="${player.score} puan">${player.score}</div>
          </div>`).join('')}</div>
          <div class="turn-callout" aria-live="polite" ${game.phase === 'finished' ? 'hidden' : ''}><strong>${selectedCell ? 'Harfini seç' : activePlayer.isAI ? 'AI hamlesi' : isOnlineGame && !onlineConnected ? 'Bağlantı kesildi' : 'Nasıl oynanır'}</strong>${escapeHtml(onlineMovePending ? 'Hamle sunucuya gönderiliyor…' : onlineStatus || turnText)}</div>
        </aside>
        <section class="board-panel panel paper-${game.paperStyle ?? 'classic'}" aria-label="Oyun tahtası" tabindex="-1">
          <div class="paper-margin-line" aria-hidden="true"></div>
          <div class="board-meta"><span>Kareli sayfa</span><span>${game.rows * game.cols - moveCount} boş kare</span></div>
          <div class="board-scroll"><div class="board" role="grid" aria-label="${game.rows} satır ve ${game.cols} sütunlu SOS tahtası" aria-rowcount="${game.rows}" aria-colcount="${game.cols}" style="--cols:${game.cols}">${cells}${scoreLinesSvg}</div></div>
          <p class="status-line" role="status" aria-live="polite">${escapeHtml(statusMessage || (lastMove?.scoredLines.length ? `${lastMove.scoredLines.length} SOS! ${activePlayer.name} bir kez daha oynuyor.` : ''))}</p>
        </section>
      </div>
      <div class="game-dock" role="group" aria-label="Oyun kontrolleri">
        <div class="dock-turn"><strong>${escapeHtml(leadText)}</strong><small>${escapeHtml(letterPrompt)}</small></div>
        <div class="letter-options" role="group" aria-label="Aktif harf seçimi"><button class="letter-button" type="button" data-letter="S" aria-label="S harfini seç" aria-pressed="${activeLetter === 'S'}" ${canChooseLetter ? '' : 'disabled'}>S</button><button class="letter-button" type="button" data-letter="O" aria-label="O harfini seç" aria-pressed="${activeLetter === 'O'}" ${canChooseLetter ? '' : 'disabled'}>O</button></div>
        ${isOnlineGame ? `<button class="dock-undo" type="button" data-action="leave-online" aria-label="Çevrim içi odadan ayrıl"><span aria-hidden="true">↗</span><small>Ayrıl</small></button>` : `<button class="dock-undo" type="button" data-action="undo" aria-label="Son hamleyi geri al" ${moveCount === 0 ? 'disabled' : ''}><span aria-hidden="true">↶</span><small>Geri al</small></button>`}
      </div>
      ${isGameMenuOpen ? `<div class="game-overlay" data-overlay="menu"><section class="game-dialog game-menu-sheet" role="dialog" aria-modal="true" aria-labelledby="game-menu-title" tabindex="-1"><div class="sheet-handle" aria-hidden="true"></div><header class="dialog-header"><div><p class="eyebrow">Oyun duraklatıldı</p><h2 id="game-menu-title">Oyun menüsü</h2></div><button class="dialog-close" type="button" data-action="close-menu" aria-label="Menüyü kapat">×</button></header><button class="menu-action menu-action-primary" type="button" data-action="close-menu"><span>Oyuna dön</span><span aria-hidden="true">▶</span></button>${isOnlineGame ? `<button class="menu-action menu-action-danger" type="button" data-action="leave-online"><span>Odadan ayrıl</span><span aria-hidden="true">↗</span></button>` : `<button class="menu-action" type="button" data-action="undo" ${moveCount === 0 ? 'disabled' : ''}><span>Son hamleyi geri al</span><span aria-hidden="true">↶</span></button><button class="menu-action menu-action-danger" type="button" data-action="request-new"><span>Yeni oyun kur</span><span aria-hidden="true">＋</span></button>`}</section></div>` : ''}
      ${isNewGameConfirmOpen ? `<div class="game-overlay" data-overlay="confirm"><section class="game-dialog confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="new-game-title" tabindex="-1"><p class="eyebrow">Yeni oyun</p><h2 id="new-game-title">Bu oyundan çıkılsın mı?</h2><p>Mevcut tahta kapatılacak. Bu işlem geri alınamaz.</p><div class="dialog-actions"><button class="secondary-button" type="button" data-action="cancel-new">Oyuna dön</button><button class="primary-button" type="button" data-action="confirm-new">Yeni oyun kur</button></div></section></div>` : ''}
      ${game.phase === 'finished' && !isNewGameConfirmOpen ? `<div class="game-overlay result-overlay"><section class="game-dialog result-dialog" role="dialog" aria-modal="true" aria-labelledby="result-title" tabindex="-1"><div class="result-medal" aria-hidden="true">${winner ? '★' : '='}</div><p class="eyebrow">Oyun tamamlandı</p><h2 id="result-title">${escapeHtml(leadText)}</h2><div class="result-scores">${game.players.map((player) => `<div><span>${escapeHtml(player.name)}</span><strong>${player.score}</strong></div>`).join('')}</div>${isOnlineGame ? '<button class="primary-button" type="button" data-action="leave-online">Lobiye dön</button>' : '<button class="primary-button" type="button" data-action="rematch">Aynı ayarlarla tekrar oyna</button><button class="text-action" type="button" data-action="request-new">Yeni oyun kur</button>'}</section></div>` : ''}
    </section>`, isOnlineGame, true);
  fitBoard();
  if (moveToAnimate === game.moves.length) moveToAnimate = null;
  const dialogs = app.querySelectorAll<HTMLElement>('.game-overlay .game-dialog');
  const activeDialog = dialogs.item(dialogs.length - 1);
  (activeDialog?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? activeDialog)?.focus();

  const boardElement = app.querySelector<HTMLElement>('.board');
  boardElement?.addEventListener('pointerdown', (event) => {
    const pointer = event as PointerEvent;
    const cell = (pointer.target as Element).closest<HTMLButtonElement>('.cell');
    if (!pointer.isPrimary || pointer.pointerType === 'touch' || pointer.button !== 0 || !cell || cell.disabled) return;
    const bounds = cell.getBoundingClientRect();
    const point = pointerToCellPoint(pointer, bounds);
    const preview = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    preview.classList.add('stroke-preview');
    preview.setAttribute('viewBox', '0 0 1 1');
    preview.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    preview.append(path);
    cell.append(preview);
    activeStroke = { cell, pointerId: pointer.pointerId, points: [point], moved: false, preview, path, width: bounds.width, height: bounds.height };
    cell.setPointerCapture(pointer.pointerId);
  });
  boardElement?.addEventListener('pointermove', (event) => {
    const pointer = event as PointerEvent;
    if (!activeStroke || activeStroke.pointerId !== pointer.pointerId) return;
    const point = pointerToCellPoint(pointer, activeStroke.cell.getBoundingClientRect());
    const first = activeStroke.points[0];
    if (!activeStroke.moved && Math.hypot((point.x - first.x) * activeStroke.width, (point.y - first.y) * activeStroke.height) >= 4) {
      activeStroke.moved = true;
    }
    const previous = activeStroke.points.at(-1)!;
    if (Math.hypot(point.x - previous.x, point.y - previous.y) >= 0.008 && activeStroke.points.length < 300) {
      activeStroke.points.push(point);
      updateStrokePreview(activeStroke.path, activeStroke.points);
    }
  });
  boardElement?.addEventListener('pointerup', (event) => {
    const pointer = event as PointerEvent;
    if (!activeStroke || activeStroke.pointerId !== pointer.pointerId) return;
    const stroke = activeStroke;
    const point = pointerToCellPoint(pointer, stroke.cell.getBoundingClientRect());
    const previous = stroke.points.at(-1)!;
    if (Math.hypot(point.x - previous.x, point.y - previous.y) >= 0.004 && stroke.points.length < 300) stroke.points.push(point);
    activeStroke = null;
    if (!stroke.moved) {
      stroke.preview.remove();
      return;
    }

    clickToSuppress = stroke.cell;
    window.setTimeout(() => { if (clickToSuppress === stroke.cell) clickToSuppress = null; }, 500);
    const letter = recognizeLetter(stroke.points);
    if (!letter) {
      selectedCell = null;
      statusMessage = 'Çizim S veya O olarak tanınmadı. Harfi yeniden çiz.';
      renderGame();
      return;
    }
    const normalizedStroke = normalizeStroke(stroke.points);
    selectedCell = { row: Number(stroke.cell.dataset.row), col: Number(stroke.cell.dataset.col) };
    makeMove(letter, normalizedStroke);
  });
  boardElement?.addEventListener('pointercancel', (event) => {
    const pointer = event as PointerEvent;
    if (activeStroke?.pointerId !== pointer.pointerId) return;
    activeStroke.preview.remove();
    activeStroke = null;
  });

  app.querySelectorAll<HTMLButtonElement>('[data-row][data-col]').forEach((button) => {
    button.addEventListener('click', () => {
      if (clickToSuppress === button) {
        clickToSuppress = null;
        return;
      }
      const row = Number(button.dataset.row);
      const col = Number(button.dataset.col);
      if (game?.cells[row * game.cols + col]) return;
      selectedCell = { row, col };
      statusMessage = '';
      makeMove(activeLetter);
    });
  });
  app.querySelectorAll<HTMLButtonElement>('[data-letter]').forEach((button) => {
    button.addEventListener('click', () => {
      const letter = button.dataset.letter as Letter;
      if (selectedCell) {
        makeMove(letter);
        return;
      }
      activeLetter = letter;
      statusMessage = `${letter} seçildi. Boş kareye dokunarak hamle yap.`;
      renderGame();
      app.querySelector<HTMLButtonElement>(`[data-letter="${letter}"]`)?.focus();
    });
  });
  app.querySelectorAll<HTMLButtonElement>('[data-action="open-menu"]').forEach((button) => button.addEventListener('click', () => {
    if (aiTimer !== null) window.clearTimeout(aiTimer);
    aiTimer = null;
    isGameMenuOpen = true;
    renderGame();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-action="fullscreen"]').forEach((button) => button.addEventListener('click', () => { void toggleFullscreen(); }));
  app.querySelectorAll<HTMLButtonElement>('[data-action="leave-online"]').forEach((button) => button.addEventListener('click', () => {
    if (onlineRoom) onlineClient?.socket.emit('room:leave', { roomId: onlineRoom.id });
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-action="close-menu"]').forEach((button) => button.addEventListener('click', () => {
    isGameMenuOpen = false;
    renderGame();
    scheduleAiMove();
    app.querySelector<HTMLButtonElement>('[data-action="open-menu"]')?.focus();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-action="request-new"]').forEach((button) => button.addEventListener('click', () => {
    if (aiTimer !== null) window.clearTimeout(aiTimer);
    aiTimer = null;
    isNewGameConfirmOpen = true;
    renderGame();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-action="cancel-new"]').forEach((button) => button.addEventListener('click', () => {
    isNewGameConfirmOpen = false;
    renderGame();
    scheduleAiMove();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-action="confirm-new"]').forEach((button) => button.addEventListener('click', () => {
    if (aiTimer !== null) window.clearTimeout(aiTimer);
    aiTimer = null;
    moveToAnimate = null;
    game = null;
    selectedCell = null;
    isGameMenuOpen = false;
    isNewGameConfirmOpen = false;
    statusMessage = '';
    localStorage.removeItem(STORAGE_KEY);
    renderSetup();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-action="rematch"]').forEach((button) => button.addEventListener('click', () => {
    if (!game) return;
    const previousGame = game;
    const aiPlayerIndexes = previousGame.players.flatMap((player, index) => player.isAI ? [index] : []);
    const difficulty = previousGame.players.find((player) => player.isAI)?.aiDifficulty ?? 'medium';
    game = createGame(previousGame.rows, previousGame.cols, previousGame.players.map((player) => player.name), aiPlayerIndexes, difficulty, previousGame.paperStyle ?? 'classic');
    selectedCell = null;
    moveToAnimate = null;
    isGameMenuOpen = false;
    statusMessage = '';
    saveGame();
    renderGame();
    scheduleAiMove();
  }));
  app.querySelectorAll<HTMLButtonElement>('[data-action="undo"]').forEach((button) => button.addEventListener('click', () => {
    if (!game || isOnlineGame) return;
    if (aiTimer !== null) window.clearTimeout(aiTimer);
    aiTimer = null;
    const undoneMove = game.moves.at(-1);
    game = undoMove(game);
    isGameMenuOpen = false;
    isNewGameConfirmOpen = false;
    selectedCell = null;
    moveToAnimate = null;
    statusMessage = 'Son hamle geri alındı.';
    saveGame();
    renderGame();
    scheduleAiMove();
    if (undoneMove) app.querySelector<HTMLButtonElement>(`[data-row="${undoneMove.row}"][data-col="${undoneMove.col}"]`)?.focus();
  }));
  app.querySelectorAll<HTMLElement>('.game-overlay').forEach((overlay) => overlay.addEventListener('click', (event) => {
    if (event.target !== overlay || overlay.classList.contains('result-overlay')) return;
    if (overlay.dataset.overlay === 'confirm') isNewGameConfirmOpen = false;
    else isGameMenuOpen = false;
    renderGame();
    scheduleAiMove();
    if (!isGameMenuOpen && !isNewGameConfirmOpen && game?.phase === 'playing') app.querySelector<HTMLButtonElement>('[data-action="open-menu"]')?.focus();
  }));
  app.querySelectorAll<HTMLElement>('.game-dialog').forEach((dialog) => {
    dialog.addEventListener('keydown', (event) => {
      const keyEvent = event as KeyboardEvent;
      if (keyEvent.key !== 'Tab') return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled)'));
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!first || !last) return;
      if (keyEvent.shiftKey && document.activeElement === first) {
        keyEvent.preventDefault();
        last.focus();
      } else if (!keyEvent.shiftKey && document.activeElement === last) {
        keyEvent.preventDefault();
        first.focus();
      }
    });
  });

  app.querySelector<HTMLElement>('.board')?.addEventListener('keydown', (event) => {
    const keyEvent = event as KeyboardEvent;
    const target = keyEvent.target as HTMLElement;
    const row = Number(target.getAttribute('data-row'));
    const col = Number(target.getAttribute('data-col'));
    if (!Number.isInteger(row) || !Number.isInteger(col)) return;
    const deltas: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (deltas[keyEvent.key]) {
      keyEvent.preventDefault();
      const [rowDelta, colDelta] = deltas[keyEvent.key];
      let nextRow = row + rowDelta;
      let nextCol = col + colDelta;
      while (nextRow >= 0 && nextRow < game!.rows && nextCol >= 0 && nextCol < game!.cols) {
        const nextCell = app.querySelector<HTMLButtonElement>(`[data-row="${nextRow}"][data-col="${nextCol}"]`);
        if (nextCell && !nextCell.disabled) {
          app.querySelectorAll<HTMLButtonElement>('.cell').forEach((cell) => { cell.tabIndex = -1; });
          nextCell.tabIndex = 0;
          nextCell.focus();
          break;
        }
        nextRow += rowDelta;
        nextCol += colDelta;
      }
    } else if (keyEvent.key.toLowerCase() === 's' || keyEvent.key.toLowerCase() === 'o') {
      keyEvent.preventDefault();
      if (target instanceof HTMLButtonElement && !target.disabled) {
        selectedCell = { row, col };
        makeMove(keyEvent.key.toUpperCase() as Letter);
      }
    }
  });
}

function pointerToCellPoint(pointer: PointerEvent, bounds: DOMRect): StrokePoint {
  return {
    x: Math.max(0, Math.min(1, (pointer.clientX - bounds.left) / bounds.width)),
    y: Math.max(0, Math.min(1, (pointer.clientY - bounds.top) / bounds.height)),
  };
}

function updateStrokePreview(path: SVGPathElement, points: StrokePoint[]): void {
  path.setAttribute('d', points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(3)} ${point.y.toFixed(3)}`).join(' '));
}

function normalizeStroke(points: StrokePoint[]): StrokePoint[] {
  return points.map(({ x, y }) => ({ x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) }));
}

function scheduleAiMove(): void {
  if (onlineMode === 'playing' || aiTimer !== null || isGameMenuOpen || isNewGameConfirmOpen || !game || game.phase !== 'playing' || !game.players[game.currentPlayerIndex].isAI) return;
  const aiPlayer = game.players[game.currentPlayerIndex];
  const difficulty = aiPlayer.aiDifficulty ?? 'medium';
  const stages = aiThinkingStages[difficulty];
  let stageIndex = 0;

  const advanceThinking = (): void => {
    if (!game || game.phase !== 'playing' || game.players[game.currentPlayerIndex].id !== aiPlayer.id) {
      aiTimer = null;
      return;
    }
    if (stageIndex < stages.length) {
      statusMessage = stages[stageIndex++];
      renderGame();
      aiTimer = window.setTimeout(advanceThinking, 360);
      return;
    }

    aiTimer = null;
    const move = chooseAIMove(game, difficulty);
    if (!move) return;
    selectedCell = { row: move.row, col: move.col };
    makeMove(move.letter);
  };

  aiTimer = window.setTimeout(advanceThinking, 180);
}

function makeMove(letter: Letter, stroke?: StrokePoint[]): void {
  if (!game || !selectedCell) return;
  if (onlineMode === 'playing') {
    if (!onlineRoom || !onlineClient?.socket.connected || onlineMovePending || game.players[game.currentPlayerIndex]?.id !== onlineProfile?.id) return;
    onlineMovePending = true;
    statusMessage = 'Hamle sunucuya gönderiliyor…';
    onlineClient.socket.emit('game:move', {
      roomId: onlineRoom.id,
      moveId: crypto.randomUUID(),
      row: selectedCell.row,
      col: selectedCell.col,
      letter,
      ...(stroke ? { stroke } : {}),
    });
    renderGame();
    return;
  }
  try {
    const movingPlayer = game.players[game.currentPlayerIndex];
    game = playMove(game, selectedCell.row, selectedCell.col, letter, stroke);
    moveToAnimate = game.moves.length;
    const lastMove = game.moves.at(-1)!;
    selectedCell = null;
    statusMessage = lastMove.scoredLines.length
      ? `${lastMove.scoredLines.length} SOS! ${game.players[game.currentPlayerIndex].name} bir kez daha oynuyor.`
      : `${movingPlayer.isAI ? 'Defter Ustası' : movingPlayer.name} ${letter} harfini ${lastMove.stroke ? 'çizdi' : 'yazdı'}.`;
    saveGame();
    renderGame();
    scheduleAiMove();
    const nextCell = app.querySelector<HTMLButtonElement>('.cell:not(:disabled)');
    if (nextCell) nextCell.focus();
    else app.querySelector<HTMLElement>('.board-panel')?.focus();
  } catch (reason) {
    statusMessage = reason instanceof Error ? reason.message : 'Hamle yapılamadı.';
    renderGame();
  }
}

async function toggleFullscreen(): Promise<void> {
  const shellElement = app.querySelector<HTMLElement>('.app-shell-game');
  if (!shellElement) return;
  if (onlineViewportFallback && !document.fullscreenElement) {
    onlineViewportFallback = false;
    shellElement.classList.remove('app-shell-online-game', 'online-viewport-fallback');
    shellElement.querySelector<HTMLElement>('header.topbar')?.removeAttribute('hidden');
    renderGame();
    return;
  }
  if (document.fullscreenElement) {
    await document.exitFullscreen().catch(() => undefined);
    onlineViewportFallback = false;
  } else if (app.requestFullscreen) {
    try {
      await app.requestFullscreen();
      onlineViewportFallback = false;
    } catch {
      onlineViewportFallback = true;
      onlineStatus = 'Tarayıcı tam ekrana izin vermedi; sade oyun görünümü açık.';
    }
  } else {
    onlineViewportFallback = true;
    onlineStatus = 'Bu tarayıcı gerçek tam ekranı desteklemiyor; sade oyun görünümü açık.';
  }
  if (onlineViewportFallback) {
    shellElement.classList.add('app-shell-online-game', 'online-viewport-fallback');
    shellElement.querySelector<HTMLElement>('header.topbar')?.setAttribute('hidden', '');
  }
  syncFullscreenControls();
  const status = app.querySelector<HTMLElement>('.status-line');
  if (status && onlineStatus) status.textContent = onlineStatus;
}

function syncFullscreenControls(): void {
  isFullscreen = Boolean(document.fullscreenElement);
  const shellElement = app.querySelector<HTMLElement>('.app-shell-game');
  if (shellElement && onlineMode !== 'playing' && !onlineViewportFallback) {
    const header = shellElement.querySelector<HTMLElement>('header.topbar');
    shellElement.classList.toggle('app-shell-online-game', isFullscreen);
    if (header) header.hidden = isFullscreen;
  }
  const button = app.querySelector<HTMLButtonElement>('[data-action="fullscreen"]');
  if (!button) return;
  button.textContent = isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran';
  button.setAttribute('aria-label', isFullscreen ? 'Tam ekrandan çık' : 'Tam ekrana geç');
  button.setAttribute('aria-pressed', String(isFullscreen));
}

window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !game) return;
  if (Date.now() - lastFullscreenChangeAt < 400) return;
  if (isNewGameConfirmOpen) {
    isNewGameConfirmOpen = false;
    renderGame();
    scheduleAiMove();
  } else if (isGameMenuOpen) {
    isGameMenuOpen = false;
    renderGame();
    scheduleAiMove();
    app.querySelector<HTMLButtonElement>('[data-action="open-menu"]')?.focus();
  } else if (game.phase === 'playing') {
    if (aiTimer !== null) window.clearTimeout(aiTimer);
    aiTimer = null;
    isGameMenuOpen = true;
    renderGame();
  }
});

window.addEventListener('resize', fitBoard);
document.addEventListener('fullscreenchange', () => {
  lastFullscreenChangeAt = Date.now();
  syncFullscreenControls();
  window.requestAnimationFrame(fitBoard);
});

const inviteTokenFromHash = new URLSearchParams(location.hash.slice(1)).get('invite');
if (inviteTokenFromHash) {
  pendingInviteToken = inviteTokenFromHash;
  history.replaceState(null, '', `${location.pathname}${location.search}`);
  void openOnline();
} else if (game) {
  renderGame();
  scheduleAiMove();
} else renderSetup();
