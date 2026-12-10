(function () {
    'use strict';

    var SYMBOLS = ['wolf', 'goat', 'plant', 'boat'];

    function createGameEngine() {
        var board = { wolf: false, goat: false, plant: false, boat: false };
        var moves = 0;
        var mode = 'playing'; // 'playing' | 'conflict' | 'victory' | 'resetting'
        var conflict = null;
        var culprits = [];

        function getSnapshot() {
            return {
                board: { wolf: board.wolf, goat: board.goat, plant: board.plant, boat: board.boat },
                moves: moves,
                mode: mode,
                conflict: conflict,
                culprits: culprits.slice()
            };
        }

        function canPress(symbol) {
            if (SYMBOLS.indexOf(symbol) === -1) {
                return false;
            }
            if (mode === 'victory' || mode === 'resetting') {
                return board[symbol] === true;
            }
            return true;
        }

        function press(symbol) {
            if (mode === 'conflict') {
                reset();
            }

            if (!canPress(symbol)) {
                return { changed: false, event: 'blocked', symbol: symbol, state: getSnapshot() };
            }

            // Resetting / Victory extinguishing branch
            if (mode === 'victory' || mode === 'resetting') {
                board[symbol] = false;
                if (!board.wolf && !board.goat && !board.plant && !board.boat) {
                    mode = 'playing';
                    moves = 0;
                    conflict = null;
                    culprits = [];
                    return { changed: true, event: 'manual_reset_complete', symbol: symbol, state: getSnapshot() };
                } else {
                    mode = 'resetting';
                    return { changed: true, event: 'extinguish_one', symbol: symbol, state: getSnapshot() };
                }
            }

            // Normal playing branch: check 'no_boat' conflict first
            if (symbol !== 'boat' && board[symbol] !== board.boat) {
                moves += 1;
                mode = 'conflict';
                conflict = 'no_boat';
                culprits = [symbol, 'boat'];
                board = { wolf: false, goat: false, plant: false, boat: false };
                return {
                    changed: true,
                    event: 'conflict',
                    symbol: symbol,
                    conflict: conflict,
                    culprits: culprits.slice(),
                    state: getSnapshot()
                };
            }

            if (symbol === 'boat') {
                board.boat = !board.boat;
            } else {
                board[symbol] = !board[symbol];
                board.boat = !board.boat;
            }
            moves += 1;

            // Check victory
            if (board.wolf && board.goat && board.plant && board.boat === true) {
                mode = 'victory';
                conflict = null;
                culprits = [];
                return { changed: true, event: 'victory', symbol: symbol, state: getSnapshot() };
            }

            // Check conflict on side opposite to boat
            var unattendedSide = !board.boat;
            var wolfLeft = (board.wolf === unattendedSide);
            var goatLeft = (board.goat === unattendedSide);
            var plantLeft = (board.plant === unattendedSide);

            if (wolfLeft && goatLeft && plantLeft) {
                mode = 'conflict';
                conflict = 'all_unattended';
                culprits = ['wolf', 'goat', 'plant'];
            } else if (wolfLeft && goatLeft) {
                mode = 'conflict';
                conflict = 'wolf_eats_goat';
                culprits = ['wolf', 'goat'];
            } else if (goatLeft && plantLeft) {
                mode = 'conflict';
                conflict = 'goat_eats_plant';
                culprits = ['goat', 'plant'];
            }

            if (mode === 'conflict') {
                board = { wolf: false, goat: false, plant: false, boat: false };
                return {
                    changed: true,
                    event: 'conflict',
                    symbol: symbol,
                    conflict: conflict,
                    culprits: culprits.slice(),
                    state: getSnapshot()
                };
            }

            return { changed: true, event: 'move', symbol: symbol, state: getSnapshot() };
        }

        function reset() {
            board = { wolf: false, goat: false, plant: false, boat: false };
            moves = 0;
            mode = 'playing';
            conflict = null;
            culprits = [];
            return getSnapshot();
        }

        return {
            getSnapshot: getSnapshot,
            canPress: canPress,
            press: press,
            reset: reset
        };
    }

    var CONFLICT_RESET_DELAY_MS = 650;

    function emitEvent(payload) {
        if (typeof root !== 'undefined' && typeof root.AltarPuzzle !== 'undefined' && typeof root.AltarPuzzle.onGameEvent === 'function') {
            root.AltarPuzzle.onGameEvent(payload);
        }
    }

    function initAltarUI() {
        var altarEl = document.getElementById('altar');
        if (!altarEl) {
            return;
        }

        var engine = createGameEngine();
        root.AltarPuzzle.engine = engine;

        var buttons = Array.prototype.slice.call(altarEl.querySelectorAll('.rune[data-symbol]'));
        var conflictTimerId = null;

        function render(snapshot) {
            altarEl.classList.toggle('altar--victory', snapshot.mode === 'victory');
            altarEl.classList.toggle('altar--conflict', snapshot.mode === 'conflict');

            buttons.forEach(function (btn) {
                var sym = btn.getAttribute('data-symbol');
                var isActive = Boolean(snapshot.board[sym]);
                var isCulprit = snapshot.mode === 'conflict' && snapshot.culprits.indexOf(sym) !== -1;

                btn.classList.toggle('is-active', isActive);
                btn.classList.toggle('is-culprit', isCulprit);
                btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
            });
        }

        buttons.forEach(function (btn) {
            btn.addEventListener('click', function () {
                var sym = btn.getAttribute('data-symbol');
                if (conflictTimerId !== null) {
                    clearTimeout(conflictTimerId);
                    conflictTimerId = null;
                }
                buttons.forEach(function (b) { b.classList.remove('is-culprit'); });
                if (altarEl.offsetWidth) {
                    void altarEl.offsetWidth;
                }

                var result = engine.press(sym);

                if (!result.changed) {
                    emitEvent(result);
                    return;
                }

                render(result.state);
                emitEvent(result);

                if (result.event === 'conflict') {
                    if (conflictTimerId !== null) {
                        clearTimeout(conflictTimerId);
                        conflictTimerId = null;
                    }
                    conflictTimerId = setTimeout(function () {
                        conflictTimerId = null;
                        var resetState = engine.reset();
                        render(resetState);
                        emitEvent({ changed: true, event: 'auto_reset', state: resetState });
                    }, CONFLICT_RESET_DELAY_MS);
                }
            });
        });

        render(engine.getSnapshot());
    }

    var root = typeof globalThis !== 'undefined' ? globalThis : window;
    root.AltarPuzzle = root.AltarPuzzle || {};
    root.AltarPuzzle.SYMBOLS = SYMBOLS;
    root.AltarPuzzle.createGameEngine = createGameEngine;
    root.AltarPuzzle.initAltarUI = initAltarUI;

    function createSoundFX() {
        var ctx = null;

        function getCtx() {
            if (typeof window === 'undefined') {
                return null;
            }
            var AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) {
                return null;
            }
            if (!ctx) {
                ctx = new AudioCtx();
            }
            if (ctx.state === 'suspended') {
                ctx.resume();
            }
            return ctx;
        }

        function playTone(freqStart, freqEnd, duration, type, peakGain, delaySec) {
            try {
                var ac = getCtx();
                if (!ac) { return; }
                var start = ac.currentTime + (delaySec || 0);
                var osc = ac.createOscillator();
                var gain = ac.createGain();
                osc.type = type || 'sine';
                osc.frequency.setValueAtTime(freqStart, start);
                if (freqEnd && freqEnd !== freqStart) {
                    osc.frequency.exponentialRampToValueAtTime(freqEnd, start + duration);
                }
                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.exponentialRampToValueAtTime(peakGain || 0.06, start + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
                osc.connect(gain);
                gain.connect(ac.destination);
                osc.start(start);
                osc.stop(start + duration + 0.02);
            } catch (e) {
                // Игнорируем ограничения аудио без влияния на игру
            }
        }

        function handleEvent(result) {
            if (!result || !result.event) { return; }
            if (result.event === 'blocked') {
                // Глухой тихий стук по неактивному камню
                playTone(115, 72, 0.08, 'triangle', 0.025, 0);
            } else if (result.event === 'move') {
                var isNowLit = result.state && result.state.board && result.state.board[result.symbol];
                if (isNowLit) {
                    playTone(293.66, 440.0, 0.24, 'sine', 0.065, 0);
                } else {
                    playTone(392.0, 293.66, 0.22, 'sine', 0.055, 0);
                }
            } else if (result.event === 'conflict') {
                // Низкий тревожный диссонанс при ошибке
                playTone(146.83, 110.0, 0.55, 'triangle', 0.08, 0);
                playTone(207.65, 155.56, 0.55, 'sawtooth', 0.035, 0.03);
            } else if (result.event === 'victory') {
                // Мягкий мистический аккорд победы (D4 - F#4 - A4 - D5)
                playTone(293.66, 293.66, 0.75, 'sine', 0.06, 0);
                playTone(369.99, 369.99, 0.75, 'sine', 0.06, 0.09);
                playTone(440.00, 440.00, 0.85, 'sine', 0.065, 0.18);
                playTone(587.33, 587.33, 0.95, 'sine', 0.07, 0.27);
            } else if (result.event === 'extinguish_one' || result.event === 'manual_reset_complete') {
                playTone(329.63, 220.0, 0.18, 'sine', 0.045, 0);
            }
        }

        return { handleEvent: handleEvent };
    }

    var soundFX = createSoundFX();
    root.AltarPuzzle.soundFX = soundFX;
    if (!root.AltarPuzzle.onGameEvent) {
        root.AltarPuzzle.onGameEvent = soundFX.handleEvent;
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initAltarUI);
        } else {
            initAltarUI();
        }
    }
})();
