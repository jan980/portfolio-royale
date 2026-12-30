// Fixed fictional entries and order make rehearsals reproducible. No storage or network.
import { draw } from "../server/game.js";
import { highlights } from "../server/highlights.js";
import { writeFileSync } from "node:fs";
const rankings = {
  Ava: "NVDA AMD TSM MSFT AVGO ASML MU QCOM ARM AMAT",
  Felix: "AAPL MSFT AMZN GOOGL META NFLX CRM ADBE NOW INTU",
  Nina: "TSLA RKLB PLTR NVDA ASTS SOFI HOOD COIN RBLX UBER",
  Luca: "AMZN GOOGL TSM JPM GS V MA AXP C BAC",
  Leo: "-TSLA -PLTR -MSTR -COIN -HOOD -RBLX -DASH -SNAP -GME -CVNA",
  Sofia: "LLY NVO UNH JNJ ABBV MRK ISRG GILD ABT TMO",
  Arthur: "NVDA MSFT AMZN TSLA META GOOGL AMD AAPL TSM AVGO DIS T VZ",
  Mila: "SPY QQQ GLD VOO IWM TLT SLV EEM VTI DIA",
  Ben: "XOM CVX OXY COP SLB EOG XLE LNG MPC VLO",
  Ida: "MSFT META -AAPL AMZN -NFLX ORCL IBM SAP PANW CRWD",
  Hugo: "CAT DE GE HON LMT RTX BA NOC LHX GD",
  Maya: "AMZN COST WMT HD TGT LOW SBUX MCD NKE LULU",
  Finn: "TSM ASML NVDA AMD INTC AVGO TXN LRCX KLAC SNPS",
  Lucy: "GOOGL META NVDA TSLA -SPY -QQQ GLD GDX XLU BRK-B",
  Theo: "PLTR SMCI MU -INTC -AMD ARM DELL CRWD NET DDOG",
  Eva: "KO PEP PG WMT JNJ MO PM CL KMB KHC",
  Noah: "COIN MSTR IBIT HOOD SOFI IREN RIOT MARA CLSK BITO",
  Lina: "COST BRK-B V MA JPM BLK SCHW SPGI MCO CME",
  Alex: "TSLA RKLB -NVDA -MSTR -META -AMZN -MSFT -AVGO -GOOGL -TSM",
  Sam: "AAPL NVDA TSLA AMZN MSFT META GOOGL AMD TSM NFLX F GM",
};
const players = Object.entries(rankings).map(([name, rank]) => ({
  name,
  id: name,
  list: rank.split(" "),
  changes: {},
  revision: 0,
}));

const order =
  "Mila Felix Luca Sofia Lina Lucy Leo Noah Alex Nina Maya Hugo Theo Finn Eva Arthur Sam Ida Ben Ava".split(
    " ",
  );
const draft = draw(
  order.map((n) => players.find((p) => p.name === n)),
  (n) => n - 1,
);
const labels =
  "SPY=SPDR S&P 500 ETF|AAPL=Apple|AMZN=Amazon|LLY=Eli Lilly|COST=Costco|GOOGL=Alphabet|TSLA=Tesla|COIN=Coinbase|RKLB=Rocket Lab|WMT=Walmart|CAT=Caterpillar|PLTR=Palantir|TSM=Taiwan Semiconductor|KO=Coca-Cola|NVDA=NVIDIA|MSFT=Microsoft|META=Meta Platforms|XOM=Exxon Mobil|AMD=Advanced Micro Devices|AVGO=Broadcom|CVX=Chevron|NFLX=Netflix|DIS=Walt Disney|PEP=PepsiCo|ASML=ASML Holding|SMCI=Super Micro Computer|DE=Deere & Company|HD=Home Depot|ASTS=AST SpaceMobile|MSTR=Strategy|BRK-B=Berkshire Hathaway|NVO=Novo Nordisk|JPM=JPMorgan Chase|CRM=Salesforce|QQQ=Invesco QQQ Trust|GLD=SPDR Gold Shares|ADBE=Adobe|GS=Goldman Sachs|UNH=UnitedHealth Group|V=Visa|IBIT=iShares Bitcoin Trust|SOFI=SoFi Technologies|TGT=Target|GE=GE Aerospace|MU=Micron Technology|INTC=Intel|PG=Procter & Gamble|T=AT&T|F=Ford Motor|OXY=Occidental Petroleum|QCOM=Qualcomm|ARM=Arm Holdings|COP=ConocoPhillips|ORCL=Oracle|GM=General Motors|VZ=Verizon|JNJ=Johnson & Johnson|TXN=Texas Instruments|HON=Honeywell|LOW=Lowe’s|HOOD=Robinhood|IREN=IREN|GDX=VanEck Gold Miners ETF|MA=Mastercard|ABBV=AbbVie|AXP=American Express|NOW=ServiceNow|VOO=Vanguard S&P 500 ETF|IWM=iShares Russell 2000 ETF|INTU=Intuit|C=Citigroup|MRK=Merck|BLK=BlackRock|XLU=Utilities Select Sector SPDR|RIOT=Riot Platforms|RBLX=Roblox|SBUX=Starbucks|LMT=Lockheed Martin|LRCX=Lam Research|MO=Altria|IBM=IBM|SLB=SLB|AMAT=Applied Materials"
    .split("|")
    .map((s) => s.split("="));
writeFileSync(
  new URL("../src/demo.json", import.meta.url),
  JSON.stringify(
    { draft, highlights: highlights({ draft, players }), catalog: labels },
    null,
    2,
  ) + "\n",
);
