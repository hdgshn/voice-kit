# voice-kit

Drop-in voice chat for a browser game or app. One file, no dependencies, no build step.

`voice-kit.js` handles the parts that are annoying to get right: asking for the
microphone, calling every other player over WebRTC, playing what comes back,
muting without dropping the call, and telling the player when the browser says no.

It does **not** do signalling. You bring a channel that can carry a small JSON
object to a named peer (a WebSocket, a data channel, a server, PeerJS, Firebase).
The kit gives you messages to send and you give it the ones you receive.

```
voice-kit.js     the module (ES module, ~330 lines, MIT)
index.html       a two-tab demo page (PeerJS from a CDN is the signalling channel)
```

Live demo: https://hdgshn.github.io/voice-kit/

## Drop it in

```js
import { VoiceKit } from 'https://hdgshn.github.io/voice-kit/voice-kit.js';

const kit = new VoiceKit({
  send: (toPeerId, data) => myChannel.send(toPeerId, data),   // required
});

// somewhere in your networking: every signalling message that arrives goes here
myChannel.onMessage = (fromPeerId, data) => {
  kit.handle(fromPeerId, data);        // ignores anything that is not a voice-* message
  // ...your own game messages
};

// a peer joined the room
kit.call(peerId);

// a button
document.querySelector('#mic').onclick = () => kit.enabled ? kit.toggle() : kit.enable();
```

That is the whole integration: one `send` callback, one `handle` call, one `call`
per peer, one button.

`kit.enable()` asks for the mic. If it is granted, the kit immediately calls every
peer it already knows about, so you can call `kit.enable()` before or after players
join. `kit.mute()` / `kit.unmute()` / `kit.toggle()` flip the outgoing track's
`enabled` flag, which keeps the connection warm and is what you want for a push-to-talk
or hold-to-mute button. `kit.disable()` releases the mic and hangs up on everyone.

## API

| call | what it does |
| --- | --- |
| `new VoiceKit({ send, selfId?, iceServers?, audioRoot?, bannerRoot?, banner?, onChange? })` | `send(to, data)` is the only required option |
| `await enable()` | asks for the mic; resolves `{ ok }` or `{ ok: false, reason: 'denied' \| 'unavailable' \| 'unsupported' }` |
| `mute()` `unmute()` `toggle()` | outgoing track on/off, call stays up |
| `call(peerId)` | offer a call to one peer (idempotent, ignores a second offer mid-flight) |
| `handle(from, data)` | feed it every signalling message you receive |
| `drop(peerId)` | hang up on one peer and tell them |
| `disable()` | stop the mic, close every call |
| `state()` | `{ enabled, muted, supported, error, peers: [{ id, state }] }` |
| `banner(text, ms)` | show the built-in banner yourself |
| `bindButton(el)` | optional: wire a button to mic/mute, sets `data-state="off" \| "on" \| "muted"` |
| `onChange(state)` | option, or assign `kit.onChange = fn` |

## What it expects from your signalling channel

Five message types, all JSON, all tiny:

```
{ t: 'voice-offer',  sdp }        { t: 'voice-answer', sdp }
{ t: 'voice-ice',    candidate }  { t: 'voice-bye' }
```

Send them exactly as the kit gives them to you, addressed to the peer id you were
given, and hand the ones you receive to `kit.handle(fromId, data)`. Your peer ids
must be stable for the life of a connection (PeerJS peer ids, socket ids, user ids
— anything stable).

The demo uses PeerJS purely because it is the shortest path to a working signalling
channel in a browser. Swap in your own: a WebSocket relay is about 15 lines.

## What it does not do

- **No signalling server.** It never opens a socket.
- **No TURN.** The default ICE config is one public STUN server, which is enough on
  the same network and most home networks but will fail between two symmetric NATs.
  Pass `iceServers` with a TURN server for that. Audio-only is light, but it still
  needs a relay when a direct path does not exist.
- **No rooms, no mute lists, no speaking indicators, no recording.** It is one mic
  and a set of peer connections.
- **No UI beyond the failure banner** and the optional button binding. Bring your own
  mic icon and styling; `data-state` is there for it.
- **No renegotiation of video or screen share.** Audio only.
- **No echo of your own audio.** You hear the other players, not yourself.

## Notes and limits

- The mic prompt needs a secure context: `https://` or `localhost`.
- Autoplay: remote audio is attached to hidden `<audio autoplay playsinline>` elements.
  If the browser blocks playback before a user gesture, the first click in your app
  clears it; `audio.play()` is retried on every incoming track.
- Two peers offering at the same moment (both press the mic together) is handled with
  the standard polite/impolite pattern: one side ignores the incoming offer and waits
  for the answer to its own, the other rolls its offer back and answers. The roles are
  fixed by comparing peer ids, and both sides reach the same verdict without extra
  configuration (it falls back to comparing SDP session ids). Pass `selfId` if you want
  to choose which side is which; the console logs `[voice-kit] glare: me=... them=...
  role=polite|impolite` whenever it happens.
- Muting keeps the connection and the microphone device open. That is deliberate
  (instant unmute, no permission prompt), and it means the browser's mic indicator
  stays on while muted. Use `disable()` to actually release the device.
- ICE candidates that arrive before the description they belong to are queued and
  applied once it lands, so a fast signalling channel does not throw them away.
- If a peer's connection fails, the entry stays in `state().peers` with
  `state: 'failed'` so a later `call()` to the same id can reuse it. Call `drop(id)`
  when a peer leaves for good.

## Licence

MIT. The demo page loads PeerJS from unpkg under its own MIT licence; the module
itself loads nothing.
