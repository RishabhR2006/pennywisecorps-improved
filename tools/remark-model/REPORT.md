# Remark model report

Made by `node tools/remark-model/train.js`. Every score below is measured through `public/js/pw-remark.js` (the code the website and app run) on the exported model.

## What it is
- 24 kinds of spending, 3293 words and phrases (English, Hinglish, Indian brands) in `kinds.js`.
- 25098 training remarks made from them: as written, inside everyday remark patterns ("rent dec", "eggs 120", "petrol ke liye") and with typing mistakes.
- Softmax (multinomial logistic) regression on hashed words, word pairs and 3 to 5 letter pieces of words, trained with AdaGrad and an L1 penalty that zeroes weak weights. Runs on the device in about a millisecond; remarks never leave the device.
- Chosen settings: {"epochs":25,"lr":0.5,"l2":0.00001,"l1":0.003}; weights below 10/127 dropped. File: 303 KB (48862 features, 61880 weights).

## Scores
Right first guess, and right within the top 3 guesses (PennyWise shows the top guesses as one-tap choices).

| Test | Remarks | Right first guess | Right in top 3 |
|---|---|---|---|
| **Blind set, with a word it was never taught** (`newwords2.tsv`) | 91 | 37.4% | 64.8% |
| Blind set, words taught only inside other phrases (`newwords2.tsv`) | 9 | 77.8% | 100.0% |
| Words hidden from training (15% of each kind, 3 splits; used to pick settings) | 1476 | 58.7% | - |
| First new-word set (seen during development; only remarks that still hold a never-taught word) | 3 | 100.0% | 100.0% |
| Everyday remarks (`realistic.tsv`; most are phrases it was taught) | 203 | 98.5% | 99.5% |
| Every taught phrase with a fresh typing mistake | 2670 | 81.6% | 94.5% |
| Every taught phrase as written (fit check) | 3293 | 99.8% | 99.8% |

## When PennyWise files a payment without asking
Only when the model is at least 60% sure **and** knows at least one word of the remark as a whole word. Otherwise it shows its best guesses, the first one picked, and the person confirms with one tap.

| Test | Filed without asking | Right when filed without asking |
|---|---|---|
| Blind set, never-taught word | 20.9% | 73.7% |
| Blind set, words from other phrases | 77.8% | 71.4% |
| First new-word set | 33.3% | 100.0% |
| Everyday remarks | 97.5% | 99.5% |
| Taught phrases with a typing mistake | 41.3% | 93.6% |

## What this means
- Everyday budget words (rent, eggs, petrol, Swiggy, recharge, EMI...) are taught and come out right almost every time.
- A word nobody taught it (a new dish, a new brand) can only be judged by pieces of words it has seen, so it is right about as often as the blind-set row says. For those it asks instead of guessing silently.
- Each time someone picks or corrects a category, PennyWise remembers it for that remark and that UPI ID, for that person only, so the same remark is filed right from then on.

## How the tests were kept fair
- `realistic.tsv` was written before the first training run and never trained on. It was scored after the first run, and the training changed afterwards (spelling-by-sound typos, compression, more words), so it is no longer blind.
- `newwords.tsv` was written before the second run; its misses were seen, and some of its words were then added to the vocabulary. Only its remarks that still hold a never-taught word are scored, and it is marked as seen.
- `newwords2.tsv` was written and frozen before the vocabulary was grown. None of its remarks were added; the trainer re-checks which of its words are taught and splits the score in two. Nothing was tuned on it.
- The settings were picked on the hidden-words test only, among settings whose file stays under 420 KB. A lighter compression (about 600 KB) was also run and scored within 2 points on every test, including the blind set; the smaller file was kept so pages load faster on phones.

## Blind set: never-taught words it got wrong
- "jowar": expected groceries, said clothes (9.2%)
- "dosa batter": expected groceries, said dining (94.6%)
- "idli batter": expected groceries, said dining (52.7%)
- "zucchini": expected groceries, said dining (18.7%)
- "beetroot": expected groceries, said dining (28.9%)
- "radish": expected groceries, said utilities (51.3%)
- "amla": expected groceries, said shopping (15.7%)
- "dates khajur": expected groceries, said dining (26.0%)
- "chia seeds": expected groceries, said health (14.8%)
- "tofu": expected groceries, said education (18.9%)
- "yogurt": expected groceries, said fitness (37.9%)
- "pulao": expected dining, said groceries (9.5%)
- "khichdi": expected dining, said family (12.3%)
- "paneer tikka": expected dining, said groceries (53.7%)
- "dal makhani": expected dining, said groceries (97.1%)
- "hakka noodles": expected dining, said groceries (85.1%)
- "burrito": expected dining, said groceries (23.5%)
- "croissant": expected dining, said shopping (10.1%)
- "jalebi": expected dining, said groceries (11.9%)
- "gulab jamun": expected dining, said savings (19.8%)
- "rasgulla": expected dining, said savings (40.6%)
- "smoothie": expected dining, said personal_care (23.0%)
- "ferry": expected transport, said groceries (66.4%)
- "pantoprazole": expected health, said clothes (30.7%)
- "azithromycin": expected health, said groceries (13.1%)
- "cetirizine": expected health, said groceries (9.2%)
- "vicks": expected health, said groceries (14.8%)
- "thermometer": expected health, said utilities (62.4%)
- "lipid profile": expected health, said education (14.2%)
- "palazzo": expected clothes, said groceries (57.4%)
- "anarkali": expected clothes, said groceries (52.5%)
- "cardigan": expected clothes, said health (32.2%)
- "thermals": expected clothes, said dining (16.1%)
- "boxers": expected clothes, said shopping (76.9%)
- "crocs": expected clothes, said health (30.7%)
- "loafers": expected clothes, said groceries (36.2%)
- "tawa": expected shopping, said rent (17.0%)
- "kadai": expected shopping, said groceries (34.8%)
- "doormat": expected shopping, said dining (10.7%)
- "hdmi cable": expected shopping, said utilities (75.8%)
- "router": expected shopping, said groceries (58.4%)
- "practical record": expected education, said health (38.8%)
- "laser tag": expected entertainment, said transport (12.4%)
- "snooker": expected entertainment, said shopping (55.1%)
- "dropbox": expected subscriptions, said health (29.8%)
- "grammarly": expected subscriptions, said family (31.0%)
- "keratin": expected personal_care, said groceries (14.5%)
- "orphanage": expected gifts, said health (28.6%)
- "langar": expected gifts, said education (29.1%)
- "tata capital": expected loans, said utilities (36.2%)
- "elss": expected savings, said clothes (13.8%)
- "kuvera": expected savings, said shopping (14.0%)
- "behen": expected family, said dining (22.3%)
- "masi": expected family, said dining (18.4%)
- "tata aig": expected insurance, said utilities (67.2%)
- "jio airfiber": expected utilities, said phone (48.3%)
- "wheel alignment": expected fuel, said health (21.9%)

## Blind set: other-phrase words it got wrong
- "dinner set": expected shopping, said dining (75.0%)
- "lip balm": expected personal_care, said health (80.1%)

## Everyday remarks it got wrong
- "rice bag": expected groceries, said shopping (84.2%)
- "mess fees": expected dining, said education (46.2%)
- "my share": expected family, said (unknown)

## Per kind
| Kind | Taught phrases | Blind set right | Everyday remarks right |
|---|---|---|---|
| Groceries | 454 | 17/28 | 24/25 |
| Eating out | 289 | 4/15 | 19/20 |
| Rent | 88 | - | 10/10 |
| Transport | 109 | 0/1 | 11/11 |
| Fuel and vehicle | 94 | 0/1 | 8/8 |
| Travel and trips | 122 | 2/2 | 8/8 |
| Bills and utilities | 109 | 0/1 | 10/10 |
| Mobile recharge | 67 | 1/1 | 7/7 |
| Clothes and shoes | 138 | 1/8 | 9/9 |
| Shopping | 202 | 1/7 | 9/9 |
| Health and medicines | 183 | 3/9 | 9/9 |
| Fitness and sports | 98 | - | 7/7 |
| Education | 140 | 2/3 | 8/8 |
| Entertainment | 134 | 2/4 | 6/6 |
| Subscriptions | 118 | 0/2 | 6/6 |
| Personal care | 120 | 2/4 | 6/6 |
| Gifts and donations | 135 | 1/3 | 7/7 |
| EMI and loans | 91 | 0/1 | 6/6 |
| Savings and investments | 104 | 2/4 | 6/6 |
| Family and friends | 143 | 1/3 | 6/7 |
| Home help and services | 131 | 1/1 | 8/8 |
| Insurance | 63 | 0/1 | 4/4 |
| Taxes and government fees | 74 | 1/1 | 3/3 |
| Other | 87 | - | 3/3 |
