# Live Talk microphone lifecycle

Live Talk requests microphone capture only when explicitly started. Ordinary board moves and automatic audio replies outside Live Talk must not request microphone access. A separate one-question microphone button stops after a final result, cancellation or 25 seconds; it is disabled while Live Talk is active.

The browser recognizer is kept open with continuous recognition requested and is not stopped or started by each spoken response. Browser-initiated disconnects may cause bounded reconnects; repeated short sessions pause Live Talk. End Live Talk, leaving Coach Arena, signing out, page hide or tab visibility loss releases capture.

Speech interruption uses distinct final transcripts and an approximate echo guard. "Wait", "stop", "hold on" and similar standalone phrases cancel playback without a provider call. A distinct new question aborts the old client turn and is submitted. Old callbacks cannot overwrite a new response. This is not true acoustic full-duplex or guaranteed instant barge-in: Android browser recognition may pause during output, echo may be misrecognized, and continuous recognition support varies. Headphones help. A reliable full-duplex solution will require a single consented audio stream with tested VAD, acoustic echo cancellation, streaming ASR and turn orchestration.

Android's privacy indicator is expected while a mic is actually active and must never be hidden. Actual signed-in mobile testing is still needed.
