// Alles, was du anpassen möchtest, steht hier.
const CONFIG = {
  // Vorsilbe der Raum-IDs auf dem kostenlosen PeerJS-Vermittlungsserver.
  peerPrefix: 'kartoffeltube-v1-',

  // Verbindungshelfer (STUN/TURN). Leer lassen = Standard von PeerJS.
  // Wenn Freunde in strengen Netzen (Mobilfunk, Uni, Firma) sich nicht verbinden
  // können, trägst du hier einen eigenen TURN-Zugang ein, z. B.:
  // [{ urls: 'stun:stun.l.google.com:19302' },
  //  { urls: 'turn:dein-anbieter.example:443', username: '...', credential: '...' }]
  iceServers: [],

  maxPlayers: 6,
  laughCooldownMs: 3000, // Pause nach einem erkannten Lacher
  laughHoldMs: 250,      // so lange muss das Lachen mindestens dauern

  punishments: [
    'Peinliches TikTok/Reel aufnehmen & posten',
    'Ein Lied nach Wahl des Chats singen (30 Sek.)',
    '10 Liegestütze oder Kniebeugen vor der Cam',
    'Profilbild für 24 Stunden ändern (Chat entscheidet)',
    'Mit komplett komischem Akzent reden für 5 Minuten',
    'Einen random Zuschauer/Kumpel anrufen und Quatsch erzählen',
    '5 Minuten ohne zu reden (Pantomime)',
    'Lustige Grimasse ziehen & als Screenshot posten',
  ],

  mediapipe: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0',
  faceModel: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
};
