# Pulse accuracy report

30-second recordings, compared with pulse oximeter readings. "Answered" = share of recordings that got a number.
Errors are in BPM and are calculated on answered recordings only, so compare methods by both.

## Unseen iPhone recordings (MTHS, 20 recordings, 47 segments)
| Method | Answered | Mean error | Within 5 BPM | Worst |
|---|---|---|---|---|
| ppg-js library | 23 (49%) | 5.35 | 78% | 49.0 |
| Our signal reader | 29 (62%) | 2.43 | 90% | 10.0 |
| Our trained model alone | 47 (100%) | 5.48 | 77% | 39.8 |
| Library + reader agree | 15 (32%) | 2.52 | 93% | 8.2 |
| New combined trained model | 5 (11%) | 1.17 | 100% (5 of 5) | 4.6 |
| **In the app now: reader + model agree** | **28 (60%)** | **2.16** | **93%** | **9.5** |

## Other phone (UbiComp, 6 people, 396 segments)
| Method | Answered | Mean error | Within 5 BPM | Worst |
|---|---|---|---|---|
| ppg-js library | 0 | - | - | - |
| Our signal reader* | 374 (94%) | 1.13 | 97% | 12.0 |
| Our trained model alone | 396 (100%) | 1.28 | 96% | 12.4 |
| New combined trained model | 223 (56%) | 0.74 | 100% | 3.6 |
| In the app now* | 368 (93%) | 1.04 | 98% | 12.0 |
*Finger-light check switched off for this phone. ppg-js kept its own check, which is the likely reason it gave no readings.

## Caveats
- The test recordings had been looked at in earlier rounds, so these are somewhat optimistic.
- Segments from the same person are not independent; the sample is about 20 iPhone recordings and 6 other people.
- ppg-js was run with default settings on replayed 30 fps colour averages; its live camera mode targets 60 fps and may do better.
- Not clinically validated. No irregular-rhythm accuracy was measured.

Credits: ppg-js (MIT, see LICENSE-ppg-js). MTHS dataset (CC BY-NC-ND 4.0). UbiComp oximetry phone data.
