export const TRACKS = [
  { id: 1, title: "Lehar Mix", artist: "Dev Ansari", album: "Midnight", g: ["#2c9a8a", "#1b3a78"], c: [0.2, 0.3, 0.5] },
  { id: 2, title: "Mausam Mix", artist: "Dev Ansari", album: "Midnight", g: ["#2c9a8a", "#1b3a78"], c: [0.6, 0.35, 0.5] },
  { id: 3, title: "Monsoon Mix", artist: "Dev Ansari", album: "Midnight", g: ["#2c9a8a", "#1b3a78"], c: [0.4, 0.4, 0.5] },
  { id: 4, title: "Tapri", artist: "Dev Ansari", album: "Midnight", g: ["#2c9a8a", "#1b3a78"], c: [0.5, 0.45, 0.5] },
  { id: 5, title: "Raahein", artist: "Dev Ansari", album: "Midnight", g: ["#2c9a8a", "#1b3a78"], c: [0.45, 0.5, 0.5] },
  { id: 6, title: "Aasmaan Mix", artist: "Aarav Mehta", album: "Aasmaan", g: ["#2f9a5a", "#1b4a68"], c: [0.65, 0.4, 0.35] },
  { id: 7, title: "Saath Acoustic", artist: "Arjun Bedi", album: "Saath", g: ["#8a9a2c", "#1f5a1b"], c: [0.45, 0.55, 0.6] },
  { id: 8, title: "Chai Time", artist: "Nila Rao", album: "Sunehri", g: ["#a0502c", "#5a5a1b"], c: [0.55, 0.45, 0.45] },
  { id: 9, title: "Satrangi", artist: "Juno Vale", album: "Satrangi", g: ["#a02c6a", "#5a2a1b"], c: [0.4, 0.45, 0.4] },
  { id: 10, title: "Dil Ki Baat Mix", artist: "Mira Sen", album: "Dil", g: ["#4a9a2c", "#2a5a6a"], c: [0.4, 0.4, 0.45] },
];

export const MOODS = ["All vibes", "Relax", "Focus", "Romantic", "Energy", "Party"];

export const MOOD_PICKS = {
  Relax: { hero: 7, list: [9, 6, 8] },
  Focus: { hero: 3, list: [5, 4, 2] },
  Romantic: { hero: 10, list: [9, 1, 6] },
  Energy: { hero: 8, list: [1, 6, 7] },
  Party: { hero: 1, list: [8, 10, 6] },
};

export const ALBUMS = [
  { id: "a1", title: "Midnight", artist: "Dev Ansari", g: ["#2f9a5a", "#1b4a68"], c: [0.3, 0.3, 0.18] },
  { id: "a2", title: "Sunehri", artist: "Nila Rao", g: ["#a0502c", "#5a5a1b"], c: [0.5, 0.35, 0.22] },
];

export const byId = (id) => TRACKS.find((t) => t.id === id);