# Kuddkrig

Artillerispel, turbaserat eller live, med mjukisdjur, för webb och mobil (installerbar PWA).

## Kom igång

```sh
bun install
bun run dev:backend    # http://localhost:3000
bun run dev:frontend   # http://localhost:5173 (öppna den här)
```

I VS Code: kör **Kuddkrig: backend + frontend** i Run and Debug (kräver tillägget *Bun for Visual Studio Code*).

Testa ensam genom att lägga till en bot i lobbyn, eller med två spelare genom att öppna spelet i ett vanligt och ett inkognitofönster.
Testa på telefonen genom att öppna Vites *Network*-adress på samma nätverk.
Installation som app kräver HTTPS, alltså en driftsatt version.

`bun test` kör testerna, `bun run typecheck` typkontrollen och `bun run build && bun run start` produktionsläget.

## Google-inloggning

Skapa en OAuth-klient (webbapp) i Google Cloud Console med callback-adressen
`https://kuddkrig.trashhead.se/api/auth/google/callback`, lokalt
`http://localhost:5173/api/auth/google/callback`. Lägg de tre variablerna i `.env`.

## Så spelar man

- **Nytt turbaserat** eller **Nytt live** ger en länk, QR-kod och spelkod. 2–4 spelare, tre mjukisar var.
- Klockan (45 s) börjar först när du trycker **Starta**, så ett spel kan pågå i dagar.
- Telefon: ◀ ▶ går, ⤒ hoppar. Dra raketen bakåt som en slangbella och släpp. Dra tillbaka till mitten för att ångra.
- Tangentbord: piltangenter eller A/D går, W eller Enter hoppar, upp/ner siktar, håll mellanslag för kraft.
- Dra på banan för att titta runt, nyp eller scrolla för att zooma.

### Live

- En mjukis var och alla spelar samtidigt. Raketkastaren laddar om på 2 sekunder.
- Tre respawns, med en kort stunds skydd efter varje. Sist kvar vinner.
- Efter tre minuter stiger vattnet.
- Alla måste vara inne för att starta. Lämnar alla pausas matchen; lämnar en står dennes mjukis kvar.

### Bottar

Den som skapat spelet kan lägga till upp till tre bottar i lobbyn, i båda spellägena, och börja direkt.
I turbaserat spelar bottarna när någon har spelet öppet, så att deras drag syns. Ger sista människan upp tar matchen slut.
Hur bra de siktar ställs in med `ANGLE_ERROR` och `POWER_ERROR` i `shared/bot.ts`.

### Lådor

Lådor singlar ner i fallskärm. Gå in i dem för att plocka upp.

- **Kuddgranat** (brun låda, 2 stycken): studsar och smäller efter 3 sekunder. Byt vapen med knappen ovanför avfyraren, eller Q.
- **Lappkit** (vit låda): syr tillbaka 40 hp.
- De flesta faller bakom de flytande öarna och landar på marken. Var femte kan fastna däruppe.
- Smällar knuffar lådorna. Skjut loss en från en platå, putta den mot dig själv eller i sjön så att motståndaren blir utan.

### Änterhake

Alla har en, och den tar aldrig slut. Byt till den med vapenknappen, sikta och släpp: gosedjuret vinschas dit kroken fäster och häver sig upp på platån. Turen tar inte slut.

Ljudet stängs av med högtalarknappen.

## Uppbyggnad

| Mapp | Innehåll |
| --- | --- |
| `shared/` | Bana, fysik, matchregler och meddelandetyper |
| `src/` | Backend: `controllers/`, `services/`, `repositories/` |
| `frontend/` | React, MUI och canvas |

Servern simulerar allt och klienten ritar. Banan byggs av ett seed plus en lista kratrar, så det är det enda som sparas.

## Miljövariabler

| Namn | Standard |
| --- | --- |
| `PORT` | `3000` |
| `DATABASE_PATH` | `kuddkrig.sqlite` (`/data/kuddkrig.sqlite` i Docker) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | tomma: Google-knappen visas inte |
| `ALLOW_GUESTS` | `true`. Sätt `false` för att kräva Google-inloggning |
| `NODE_ENV` | `production` ger säkra kakor och kontroll av WebSocket-ursprung |

Kör en (1) instans: pågående turer ligger i minnet.
