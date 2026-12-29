// Lectura de fuentes públicas. Los permisos los decide Firestore con la sesión del administrador.
const ACB='https://acb.com/es/liga/tabla-mercado/2026-27';
const euro='https://api-live.euroleague.net/v2/competitions';
const codes={
 OLY:'Olympiacos',MUN:'FC Bayern Munich',ZAL:'Žalgiris Kaunas',HTA:'Hapoel Tel Aviv',BES:'Beşiktaş',BAR:'FC Barcelona',PRS:'Paris Basketball',MIL:'Olimpia Milan',VIR:'Virtus Bologna',BAS:'Baskonia',MAD:'Real Madrid',DUB:'Dubai Basketball',PAR:'Partizan',TEL:'Maccabi Tel Aviv',ASV:'LDLC ASVEL',ULK:'Fenerbahçe',RED:'Crvena Zvezda',IST:'Anadolu Efes',PAN:'Panathinaikos',PAM:'Valencia Basket',
 BOS:'Bosna Sarajevo',WRO:'Śląsk Wrocław',MAN:'Manresa',TTK:'Türk Telekom',SIA:'Šiauliai',BGS:'San Pablo Burgos',BOU:'JL Bourg',TNF:'La Laguna Tenerife',LJU:'Cedevita Olimpija',CLU:'U-BT Cluj-Napoca',BLK:'Balkan Botevgrad',TRN:'Trento',KLA:'Neptunas',ARI:'Aris Thessaloniki',RIG:'Rīgas Zeļļi',PAO:'PAOK Thessaloniki',MRO:'Maxima Roma',BCR:'Club Roma SQPR',BUR:'Tofaş Bursa',BUD:'Budućnost Pogdorica',LLI:'London Lions',ULM:'ratiopharm Ulm',TRT:'Derthona',LKB:'Lietkabelis',LEM:'Le Mans Sarthe',JER:'Hapoel Jerusalem',NIN:'Niners Chemnitz',BAH:'Bahçesehir',VNC:'Reyer Venezia',NAP:'Napoli Basket',FRA:'Skyliners Frankfurt',RTK:'Rostock Seawolves'
};
const names={'Kosner Baskonia':'Baskonia','Unicaja':'Unicaja Málaga','Asisa Joventut':'Joventut Badalona','Recoletas Salud San Pablo Burgos':'San Pablo Burgos','FIATC Girona':'Bàsquet Girona','Barça':'FC Barcelona','Casademont Zaragoza':'Zaragoza','Kids&Us Manresa':'Manresa','iLERNA Lleida':'Lleida','Monbus Obradoiro':'Obradoiro','Leyma Coruña':'Básquet Coruña','MoraBanc Andorra':'Morabanc Andorra','Río Breogán':'Breogán','Surne Bilbao':'Bilbao Basket','Dreamland Gran Canaria':'Gran Canaria'};
const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
const spanish=t=>Object.hasOwn(names,t)?names[t]:clean(t);
const links=s=>/^https:\/\/(?:www\.)?acb\.com\//.test(s)?s:ACB;
const get=async url=>{
 const res=await fetch(url,{signal:AbortSignal.timeout(10500)});
 if(!res.ok)throw Error('HTTP '+res.status);
 return res.text();
};
function parseACB(html){
 // La misma tabla que se entrega al navegador, separada del bloque de rumores.
 const raw=[...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map(m=>JSON.parse(m[1])).join('');
 const start=raw.lastIndexOf('"allTransfers":[');
 if(start<0)throw Error('Tabla ACB ausente');
 let depth=1,quoted=false,end=start;
 for(;end<raw.length;end++){
   const c=raw[end];
   if(quoted && c==='\\'){end++;continue}
   if(c==='"')quoted=!quoted;
   if(!quoted&&c==='{')depth++;
   if(!quoted&&c==='}'&&!--depth)break;
 }
 const {clubs,allTransfers}=JSON.parse('{'+raw.slice(start,end+1));
 const people=[],events=[];
 function team(ref){
   const code=typeof ref==='string'?ref.match(/:allTransfers:(\d+):club$/)?.[1]:null;
   const name=spanish((code!=null?allTransfers[code]?.club:ref)?.fullName);
   if(!name)throw Error('Club ACB sin resolver');
   return name;
 }
 for(const r of allTransfers){
   const club=team(r.club),kind=({FICHAJE:'Alta',RENOVACION:'Renovación',CESION:'Cesión'})[r.transferType];
   if(kind&&r.playerName)events.push({name:clean(r.playerName),team:club,dt:r.position==='ENTRENADOR',kind,date:r.transferDate||'',other:kind==='Renovación'?club:spanish(r.clubOrigin),url:links(r.link)});
 }
 for(const c of clubs){
   const club=team(c.club);
   for(const p of [...c.players,c.trainer])if(p?.name)people.push({team:club,name:clean(p.name),dt:p===c.trainer});
   for(const p of c.departures||[])if(p.playerName)events.push({team:club,name:clean(p.playerName),kind:'Baja',date:'',other:spanish(p.newClub),url:ACB});
 }
 return {url:ACB,people,events};
}
function parseEuro(rows,url){
 const people=[],past=[];
 for(const p of rows){
   if(!['J','E'].includes(p.type)||!p.person?.name||!p.club?.code)continue;
   const team=codes[p.club.code]||clean(p.club.name);
   const name=clean(p.person.name).split(/,\s*/).reverse().join(' ').toLowerCase().replace(/(^|[\s'’.-])(\p{L})/gu,(_,a,b)=>a+b.toUpperCase());
   const info={team,name,dt:p.type==='E'};
   if(p.active===true)people.push(info);
   else if(p.active===false)past.push(info);
 }
 return {url,people,past};
}
async function collect(key){
 if(key==='ACB')return parseACB(await get(ACB));
 const code=key==='EuroLeague'?'E':'U';
 const url=euro+'/'+code+'/seasons/'+code+'2026/people';
 const page=async n=>JSON.parse(await get(url+'?limit=500&offset='+n));
 const first=await page(0),total=Number(first.total);
 if(!total||total>5000||!first.data?.length)throw Error('Paginación desconocida');
 const more=await Promise.all(Array.from({length:Math.ceil(total/first.data.length)-1},(_,i)=>page((i+1)*first.data.length)));
 const rows=first.data.concat(...more.map(x=>x.data));
 if(rows.length!==total)throw Error('Lista incompleta');
 return parseEuro(rows,url);
}
const clubIds={
  "GBL": {
    "00000010": "AEK",
    "00000005": "Aris Thessaloniki",
    "0041ADCB": "Vikos Ioanninon",
    "3CA10C07": "Doxa Lefkadas",
    "00000011": "Iraklis",
    "B742845D": "Karditsas",
    "0000000A": "Kolossos Rodas",
    "0000000F": "Maroussi",
    "BB4B460F": "Mykonos",
    "00000002": "Olympiacos",
    "00000001": "Panathinaikos",
    "0000000C": "PAOK Thessaloniki",
    "0000000D": "Peristeri",
    "2A25C696": "Promitheas Patras"
  },
  "LNB Pro A": {
    "1858": "Boulazac",
    "1859": "JL Bourg",
    "1860": "Élan Chalon",
    "1861": "Cholet",
    "1862": "JDA Dijon",
    "1863": "BCM Gravelines Dunkerque",
    "1864": "Le Mans Sarthe",
    "1865": "Limoges",
    "1866": "LDLC ASVEL",
    "1868": "SLUC Nancy",
    "1869": "Nanterre 92",
    "1870": "Paris Basketball",
    "1871": "Pau-Lacq-Orthez",
    "1872": "Chorale Roanne",
    "1892": "Saint-Quentin",
    "1873": "Strasbourg"
  },
  "Winner League": {
    "2111": "Maccabi Tel Aviv",
    "2112": "Hapoel Tel Aviv",
    "2113": "Ironi Ramat Gan",
    "2114": "Hapoel Jerusalem",
    "2115": "Hapoel Holon",
    "2116": "Ironi Kiryat Ata",
    "2117": "Hapoel HaEmek",
    "2118": "Ironi Ness Ziona",
    "2119": "Hapoel Be'er Sheva",
    "2120": "Bnei Herzeliya",
    "2121": "Hapoel Galil Elyon",
    "2122": "Maccabi Rishon LeZion",
    "2123": "Maccabi Ashdod",
    "2124": "Hapoel Ironi Eliat"
  }
};
// Catálogo de páginas públicas fijado por el servidor. Los parámetros del cliente solo eligen clubes.
const rosterPages={
  "LBA": {
    "itlc0": ["Pallacanestro Cantù", "https://www.legabasket.it/api/teams/get-team-roster?id=1765"],
    "itlc1": ["APU Udine", "https://www.legabasket.it/api/teams/get-team-roster?id=1771"],
    "itlc2": ["Olimpia Milan", "https://www.legabasket.it/api/teams/get-team-roster?id=1751"],
    "itlc3": ["Club Roma SQPR", "https://www.legabasket.it/api/teams/get-team-roster?id=1761"],
    "itlc4": ["Derthona", "https://www.legabasket.it/api/teams/get-team-roster?id=1752"],
    "itlc5": ["Trento", "https://www.legabasket.it/api/teams/get-team-roster?id=1763"],
    "itlc6": ["Scafati Basket", "https://www.legabasket.it/api/teams/get-team-roster?id=1768"],
    "itlc7": ["Maxima Roma", "https://www.legabasket.it/api/teams/get-team-roster?id=1762"],
    "itlc8": ["Napoli Basket", "https://www.legabasket.it/api/teams/get-team-roster?id=1772"],
    "itlc9": ["Treviso", "https://www.legabasket.it/api/teams/get-team-roster?id=1764"],
    "itlc10": ["Pallacanestro Varese", "https://www.legabasket.it/api/teams/get-team-roster?id=1766"],
    "itlc11": ["Pallacanestro Trieste", "https://www.legabasket.it/api/teams/get-team-roster?id=1767"],
    "itlc12": ["Verona", "https://www.legabasket.it/api/teams/get-team-roster?id=1769"],
    "itlc13": ["Reyer Venezia", "https://www.legabasket.it/api/teams/get-team-roster?id=1753"],
    "itlc14": ["Pallacanestro Reggiana", "https://www.legabasket.it/api/teams/get-team-roster?id=1760"],
    "itlc15": ["Virtus Bologna", "https://www.legabasket.it/api/teams/get-team-roster?id=1750"]
  },
  "Serie A2": {
    "it2c0": ["Avellino", "https://www.legapallacanestro.com/serie-a2/halley-campania-avellino-basket"],
    "it2c1": ["Fortitudo Bologna", "https://www.legapallacanestro.com/serie-a2/flats-service-fortitudo-bologna"],
    "it2c2": ["Brindisi", "https://www.legapallacanestro.com/serie-a2/valtur-brindisi"],
    "it2c3": ["Sporting Club Juvecaserta", "https://www.legapallacanestro.com/serie-a2/provalue-juvecaserta-2021"],
    "it2c4": ["Tramec Cento", "https://www.legapallacanestro.com/serie-a2/sella-cento"],
    "it2c5": ["United Eagles Cividale", "https://www.legapallacanestro.com/serie-a2/ueb-gesteco-cividale"],
    "it2c6": ["Juvi Cremona 1952", "https://www.legapallacanestro.com/serie-a2/ferraroni-juvi-cremona-1952"],
    "it2c7": ["Forli", "https://www.legapallacanestro.com/serie-a2/unieuro-forl%C3%AC"],
    "it2c8": ["Libertas Livorno", "https://www.legapallacanestro.com/serie-a2/libertas-livorno-1947"],
    "it2c9": ["Mestre", "https://www.legapallacanestro.com/serie-a2/gemini-mestre"],
    "it2c10": ["Urania Basket Milano", "https://www.legapallacanestro.com/serie-a2/wegreenit-urania-milano"],
    "it2c11": ["Gema Montecatini", "https://www.legapallacanestro.com/serie-a2/la-t-tecnica-gema-montecatini"],
    "it2c12": ["Pesaro", "https://www.legapallacanestro.com/serie-a2/cmt-orange-tools-pesaro"],
    "it2c13": ["Tesi Pistoia", "https://www.legapallacanestro.com/serie-a2/lumos-pistoia-basket"],
    "it2c14": ["Rieti", "https://www.legapallacanestro.com/serie-a2/rsr-sebastiani-rieti"],
    "it2c15": ["Rimini", "https://www.legapallacanestro.com/serie-a2/dole-basket-rimini"],
    "it2c16": ["Ruvo di Puglia", "https://www.legapallacanestro.com/serie-a2/crifo-wines-ruvo-di-puglia"],
    "it2c17": ["Dinamo Sassari", "https://www.legapallacanestro.com/serie-a2/banco-di-sardegna-sassari"],
    "it2c18": ["Basket Torino", "https://www.legapallacanestro.com/serie-a2/reale-mutua-torino"],
    "it2c19": ["Vigevano 1955", "https://www.legapallacanestro.com/serie-a2/elachem-vigevano-1955"]
  },
  "BBL": {
    "dec0": ["ALBA Berlin", "https://www.easycredit-bbl.de/teams/413/2026"],
    "dec1": ["FC Bayern Munich", "https://www.easycredit-bbl.de/teams/486/2026"],
    "dec2": ["Bamberg Basket", "https://www.easycredit-bbl.de/teams/420/2026"],
    "dec3": ["Baskets Bonn", "https://www.easycredit-bbl.de/teams/415/2026"],
    "dec4": ["Würzburg Baskets", "https://www.easycredit-bbl.de/teams/540/2026"],
    "dec5": ["ratiopharm Ulm", "https://www.easycredit-bbl.de/teams/418/2026"],
    "dec6": ["Rasta Vechta", "https://www.easycredit-bbl.de/teams/541/2026"],
    "dec7": ["Gladiators Trier", "https://www.easycredit-bbl.de/teams/414/2026"],
    "dec8": ["Rostock Seawolves", "https://www.easycredit-bbl.de/teams/551/2026"],
    "dec9": ["Riesen Ludwigsburg", "https://www.easycredit-bbl.de/teams/433/2026"],
    "dec10": ["Oldenburg", "https://www.easycredit-bbl.de/teams/430/2026"],
    "dec11": ["Niners Chemnitz", "https://www.easycredit-bbl.de/teams/485/2026"],
    "dec12": ["SYNTAINICS MBC", "https://www.easycredit-bbl.de/teams/428/2026"],
    "dec13": ["Hamburg Towers", "https://www.easycredit-bbl.de/teams/554/2026"],
    "dec14": ["Skyliners Frankfurt", "https://www.easycredit-bbl.de/teams/426/2026"],
    "dec15": ["Jena", "https://www.easycredit-bbl.de/teams/483/2026"],
    "dec16": ["Phoenix Hagen", "https://www.easycredit-bbl.de/teams/473/2026"],
    "dec17": ["Braunschweig", "https://www.easycredit-bbl.de/teams/422/2026"]
  },
  "ProA": {
    "de2c0": ["Artland Dragons", "https://www.2basketballbundesliga.de/teams/kader/435/"],
    "de2c1": ["BG Göttingen", "https://www.2basketballbundesliga.de/teams/kader/477/"],
    "de2c2": ["Eisbären Bremerhaven", "https://www.2basketballbundesliga.de/teams/kader/439/"],
    "de2c3": ["SG Lützel-Post Koblenz", "https://www.2basketballbundesliga.de/teams/kader/569/"],
    "de2c4": ["ETB Miners Essen", "https://www.2basketballbundesliga.de/teams/kader/444/"],
    "de2c5": ["Gießen 46ers", "https://www.2basketballbundesliga.de/teams/kader/421/"],
    "de2c6": ["Crailsheim Merlins", "https://www.2basketballbundesliga.de/teams/kader/446/"],
    "de2c7": ["Kirchheim Knights", "https://www.2basketballbundesliga.de/teams/kader/527/"],
    "de2c8": ["Medi Bayreuth", "https://www.2basketballbundesliga.de/teams/kader/425/"],
    "de2c9": ["MLP Academics Heidelberg", "https://www.2basketballbundesliga.de/teams/kader/488/"],
    "de2c10": ["Nürnberg Falcons", "https://www.2basketballbundesliga.de/teams/kader/447/"],
    "de2c11": ["OrangeAcademy", "https://www.2basketballbundesliga.de/teams/kader/537/"],
    "de2c12": ["Paderborn Baskets", "https://www.2basketballbundesliga.de/teams/kader/475/"],
    "de2c13": ["PS Karlsruhe LIONS", "https://www.2basketballbundesliga.de/teams/kader/557/"],
    "de2c14": ["RheinStars Köln", "https://www.2basketballbundesliga.de/teams/kader/556/"],
    "de2c15": ["SBB Börde Baskets", "https://www.2basketballbundesliga.de/teams/kader/570/"],
    "de2c16": ["VfL AstroStars Bochum", "https://www.2basketballbundesliga.de/teams/kader/436/"],
    "de2c17": ["Tigers Tübingen", "https://www.2basketballbundesliga.de/teams/kader/432/"]
  },
  "ABA League": {
    "abac0": ["Borac Čačak", "https://www.aba-liga.com/team/43/26/1/0/borac-mozzart/"],
    "abac1": ["Bosna Sarajevo", "https://www.aba-liga.com/team/1/26/1/0/bosna-bh-telecom/"],
    "abac2": ["Budućnost Pogdorica", "https://www.aba-liga.com/team/12/26/1/0/buducnost-voli/"],
    "abac3": ["Cibona Zagreb", "https://www.aba-liga.com/team/2/26/1/0/cibona/"],
    "abac4": ["U-BT Cluj-Napoca", "https://www.aba-liga.com/team/100/26/1/0/u-bt-cluj-napoca/"],
    "abac5": ["Cedevita Olimpija", "https://www.aba-liga.com/team/66/26/1/0/cedevita-olimpija/"],
    "abac6": ["Crvena Zvezda", "https://www.aba-liga.com/team/18/26/1/0/crvena-zvezda-meridianbet/"],
    "abac7": ["Dubai Basketball", "https://www.aba-liga.com/team/95/26/1/0/dubai-basketball/"],
    "abac8": ["FMP Belgrado", "https://www.aba-liga.com/team/17/26/1/0/fmp-mrbit/"],
    "abac9": ["Igokea", "https://www.aba-liga.com/team/30/26/1/0/igokea-m-tel/"],
    "abac10": ["Ilirija", "https://www.aba-liga.com/team/92/26/1/0/perspektiva-ilirija/"],
    "abac11": ["Krka", "https://www.aba-liga.com/team/10/26/1/0/krka/"],
    "abac12": ["Mega", "https://www.aba-liga.com/team/33/26/1/0/mega-superbet/"],
    "abac13": ["Partizan", "https://www.aba-liga.com/team/22/26/1/0/partizan-mozzart-bet/"],
    "abac14": ["Slovan Bratislava", "https://www.aba-liga.com/team/110/26/1/0/slovan-bratislava/"],
    "abac15": ["SC Derby", "https://www.aba-liga.com/team/74/26/1/0/sc-derby/"],
    "abac16": ["Široki TT Kabeli", "https://www.aba-liga.com/team/6/26/1/0/hkk-siroki-tt-kabeli/"],
    "abac17": ["Spartak Subotica", "https://www.aba-liga.com/team/91/26/1/0/spartak-office-shoes/"],
    "abac18": ["Vienna BC", "https://www.aba-liga.com/team/101/26/1/0/bc-vienna/"],
    "abac19": ["Zadar", "https://www.aba-liga.com/team/3/26/1/0/zadar/"]
  },
  "ABA 2": {
    "aba2c0": ["Borac Banja Luka", "https://druga.aba-liga.com/team/76/26/2/0/borac-wwin/"],
    "aba2c1": ["Hercegovac Aling-Conel", "https://druga.aba-liga.com/team/112/26/2/0/hercegovac-aling-conel/"],
    "aba2c2": ["Mornar Bar", "https://druga.aba-liga.com/team/38/26/2/0/mornar-barsko-zlato/"],
    "aba2c3": ["MZT Skopje Aerodrom", "https://druga.aba-liga.com/team/32/26/2/0/mzt-skopje-aerodrom/"],
    "aba2c4": ["KK Podgorica", "https://druga.aba-liga.com/team/75/26/2/0/podgorica-bemax/"],
    "aba2c5": ["Primorje 1945", "https://druga.aba-liga.com/team/104/26/2/0/primorje-1945/"],
    "aba2c6": ["GGD Šenčur", "https://druga.aba-liga.com/team/88/26/2/0/ggd-sencur/"],
    "aba2c7": ["OKK Sloboda Tuzla", "https://druga.aba-liga.com/team/48/26/2/0/sloboda-energoinvest/"],
    "aba2c8": ["Sloboda Užice", "https://druga.aba-liga.com/team/71/26/2/0/sloboda-uzice/"],
    "aba2c9": ["Sutjeska", "https://druga.aba-liga.com/team/37/26/2/0/sutjeska-elektroprivreda-niksic/"],
    "aba2c10": ["TFT Skopje", "https://druga.aba-liga.com/team/87/26/2/0/tft-skopje/"],
    "aba2c11": ["ECE Triglav Kranj", "https://druga.aba-liga.com/team/113/26/2/0/ece-triglav-kranj/"],
    "aba2c12": ["Virtus Zagreb", "https://druga.aba-liga.com/team/90/26/2/0/virtus-zagreb/"],
    "aba2c13": ["Vojvodina", "https://druga.aba-liga.com/team/82/26/2/0/vojvodina-mts/"],
    "aba2c14": ["Basket Živinice", "https://druga.aba-liga.com/team/114/26/2/0/basket-zivinice/"],
    "aba2c15": ["Zlatibor Čajetina", "https://druga.aba-liga.com/team/70/26/2/0/zlatibor-mozzart/"]
  },
  "PLK": {
    "plc0": ["MKS Dąbrowa Górnicza", "https://plk.pl/druzyny/1490/mks-dabrowa-gornicza/sklad"],
    "plc1": ["Arka Gdynia", "https://plk.pl/druzyny/121/amw-arka-gdynia/sklad"],
    "plc2": ["Dziki Warszawa", "https://plk.pl/druzyny/11257/dziki-warszawa/sklad"],
    "plc3": ["Śląsk Wrocław", "https://plk.pl/druzyny/110/wks-slask-wroclaw/sklad"],
    "plc4": ["Anwil Włocławek", "https://plk.pl/druzyny/33/anwil-wloclawek/sklad"],
    "plc5": ["Wilki Morskie Szczecin", "https://plk.pl/druzyny/943/king-szczecin/sklad"],
    "plc6": ["Twarde Pierniki Toruń", "https://plk.pl/druzyny/101/arriva-lotto-twarde-pierniki-torun/sklad"],
    "plc7": ["Astoria Bydgoszcz", "https://plk.pl/druzyny/4162/enea-laciate-astoria-bydgoszcz/sklad"],
    "plc8": ["Zastal Zielona Góra", "https://plk.pl/druzyny/769/orlen-zastal-zielona-gora/sklad"],
    "plc9": ["Start Lublin", "https://plk.pl/druzyny/22/pge-start-lublin/sklad"],
    "plc10": ["Górnik Wałbrzych", "https://plk.pl/druzyny/11296/gornik-zamek-ksiaz-walbrzych/sklad"],
    "plc11": ["Legia Varsovia", "https://plk.pl/druzyny/11/legia-warszawa/sklad"],
    "plc12": ["Stal Ostrów Wielkopolski", "https://plk.pl/druzyny/11309/tasomix-rosiek-stal-ostrow-wielkopolski/sklad"],
    "plc13": ["GTK Gliwice", "https://plk.pl/druzyny/2310/euvic-gtk-gliwice/sklad"],
    "plc14": ["Trefl Sopot", "https://plk.pl/druzyny/112/energa-trefl-sopot/sklad"],
    "plc15": ["Czarni Słupsk", "https://plk.pl/druzyny/8607/energa-czarni-slupsk/sklad"]
  },
  "LKL": {
    "ltc0": ["Gargždai Basketball", "https://en.lkl.lt/komandos/gargzdai"],
    "ltc1": ["Jonava", "https://en.lkl.lt/komandos/hipocredit"],
    "ltc2": ["Utenos Juventus", "https://en.lkl.lt/komandos/juventus"],
    "ltc3": ["Lietkabelis", "https://en.lkl.lt/komandos/lietkabelis"],
    "ltc4": ["Neptunas", "https://en.lkl.lt/komandos/neptunas"],
    "ltc5": ["BC Nevėžis", "https://en.lkl.lt/komandos/nevezis-paskolu-klubas"],
    "ltc6": ["Lietuvos Rytas", "https://en.lkl.lt/komandos/rytas"],
    "ltc7": ["Šiauliai", "https://en.lkl.lt/komandos/siauliai"],
    "ltc8": ["Tauragė", "https://en.lkl.lt/komandos/taurage"],
    "ltc9": ["Žalgiris Kaunas", "https://en.lkl.lt/komandos/zalgiris"]
  },
  "NKL": {
    "lt2c0": ["Alytaus Patriotai", "https://nkl.lt/komandos/alytaus-patriotai/"],
    "lt2c1": ["Jurbarkas-Karys-Manvesta", "https://nkl.lt/komandos/jurbarko-jurbarkas-karys-manvesta/"],
    "lt2c2": ["KK Atletas", "https://nkl.lt/komandos/kauno-r-atletas/"],
    "lt2c3": ["Kauno r. Omega-Tauras-LSU", "https://nkl.lt/komandos/kauno-r-omega-tauras-lsu/"],
    "lt2c4": ["Žalgiris-2 Kaunas", "https://nkl.lt/komandos/kauno-zalgiris-2/"],
    "lt2c5": ["Kėdainių Kėdainiai BC", "https://nkl.lt/komandos/kedainiu-kedainiai-bc/"],
    "lt2c6": ["Klaipėdos Neptūnas-II", "https://nkl.lt/komandos/klaipedos-neptunas-ii/"],
    "lt2c7": ["Kretingos Kretinga-FlexBlow", "https://nkl.lt/komandos/kretingos-kretinga-flexblow/"],
    "lt2c8": ["Marijampolės Sūduva", "https://nkl.lt/komandos/marijampoles-suduva/"],
    "lt2c9": ["M-Basket Mažeikiai", "https://nkl.lt/komandos/mazeikiu-m-basket/"],
    "lt2c10": ["Palangos Palanga", "https://nkl.lt/komandos/palangos-palanga/"],
    "lt2c11": ["Plungės Olimpas", "https://nkl.lt/komandos/plunges-olimpas/"],
    "lt2c12": ["Vytis-VDU Šakiai", "https://nkl.lt/komandos/sakiu-vytis-vdu/"],
    "lt2c13": ["Šilutės Šilutė-PDS.lt", "https://nkl.lt/komandos/silutes-silute-pds-lt/"],
    "lt2c14": ["Telšių Telšiai", "https://nkl.lt/komandos/telsiu-telsiai/"],
    "lt2c15": ["Ukmergės Stekas", "https://nkl.lt/komandos/ukmerges-stekas/"],
    "lt2c16": ["Vilkaviškio Perlas Go", "https://nkl.lt/komandos/vilkaviskio-perlas-go/"],
    "lt2c17": ["BC Rytas-2", "https://nkl.lt/komandos/vilniaus-rytas-2/"]
  },
  "1 Liga Polska": {
    "pl2c0": ["BS Polonia Bytom", "https://1lm.pzkosz.pl/druzyny/d/10413/bs-polonia-bytom.html"],
    "pl2c1": ["Datzzy Kotwica Port Kołobrzeg", "https://1lm.pzkosz.pl/druzyny/d/14306/datzzy-kotwica-port-kolobrzeg.html"],
    "pl2c2": ["Decka Pelplin", "https://1lm.pzkosz.pl/druzyny/d/7625/decka-pelplin.html"],
    "pl2c3": ["Enea Basket Poznań", "https://1lm.pzkosz.pl/druzyny/d/7641/enea-basket-poznan.html"],
    "pl2c4": ["GKS Tychy", "https://1lm.pzkosz.pl/druzyny/d/785/gks-tychy.html"],
    "pl2c5": ["KKS Polonia Warszawa", "https://1lm.pzkosz.pl/druzyny/d/9523/kks-polonia-warszawa.html"],
    "pl2c6": ["KSK Qemetica Noteć Inowrocław", "https://1lm.pzkosz.pl/druzyny/d/11297/ksk-qemetica-notec-inowroclaw.html"],
    "pl2c7": ["ŁKS Coolpack Łódź", "https://1lm.pzkosz.pl/druzyny/d/14303/lks-coolpack-lodz.html"],
    "pl2c8": ["Miasto Szkła Krosno", "https://1lm.pzkosz.pl/druzyny/d/4132/miasto-szkla-krosno.html"],
    "pl2c9": ["OPTeam Resovia Rzeszów", "https://1lm.pzkosz.pl/druzyny/d/14302/opteam-resovia-rzeszow.html"],
    "pl2c10": ["PGE Spójnia Stargard", "https://1lm.pzkosz.pl/druzyny/d/3022/pge-spojnia-stargard.html"],
    "pl2c11": ["SKS Starogard Gdański", "https://1lm.pzkosz.pl/druzyny/d/10435/sks-starogard-gdanski.html"],
    "pl2c12": ["Solvera Sokół Łańcut", "https://1lm.pzkosz.pl/druzyny/d/12772/solvera-sokol-lancut.html"],
    "pl2c13": ["Weegree AZS Politechnika Opolska", "https://1lm.pzkosz.pl/druzyny/d/14301/weegree-azs-politechnika-opolska.html"],
    "pl2c14": ["WKK Wrocław", "https://1lm.pzkosz.pl/druzyny/d/3009/wkk-active-hotel-wroclaw.html"],
    "pl2c15": ["Zdrovo Polonia 1912 Leszno", "https://1lm.pzkosz.pl/druzyny/d/14460/zdrovo-polonia-1912-leszno.html"]
  },
  "OBLK": {
    "plwc0": ["1KS Ślęza Wrocław", "https://basketligakobiet.pl/druzyny/d/1451/1ks-sleza-wroclaw.html"],
    "plwc1": ["Artego Bydgoszcz", "https://basketligakobiet.pl/druzyny/d/12756/artego-bydgoszcz.html"],
    "plwc2": ["Contimax MOSIR Bochnia", "https://basketligakobiet.pl/druzyny/d/11280/contimax-mosir-bochnia.html"],
    "plwc3": ["Enea AZS Politechnika Poznań", "https://basketligakobiet.pl/druzyny/d/2510/enea-azs-politechnika-poznan.html"],
    "plwc4": ["Energa Toruń", "https://basketligakobiet.pl/druzyny/d/750/energa-torun.html"],
    "plwc5": ["Isands JTEC Wichoś Jelenia Góra", "https://basketligakobiet.pl/druzyny/d/12766/isands-jtec-wichos-jelenia-gora.html"],
    "plwc6": ["Lotto AZS UMCS Lublin", "https://basketligakobiet.pl/druzyny/d/741/lotto-azs-umcs-lublin.html"],
    "plwc7": ["Lotto MKS Pruszków", "https://basketligakobiet.pl/druzyny/d/153/lotto-mks-pruszkow.html"],
    "plwc8": ["MB Zagłębie Sosnowiec", "https://basketligakobiet.pl/druzyny/d/11301/mb-zaglebie-sosnowiec.html"],
    "plwc9": ["PGE Wisła Kraków", "https://basketligakobiet.pl/druzyny/d/12764/pge-wisla-krakow-.html"],
    "plwc10": ["Pro-Network Enea AJP Gorzów Wlkp.", "https://basketligakobiet.pl/druzyny/d/12765/pro-network-enea-ajp-gorzow-wlkp-.html"],
    "plwc11": ["SKK Polonia Warszawa", "https://basketligakobiet.pl/druzyny/d/3004/skk-polonia-warszawa.html"],
    "plwc12": ["Widzew Łódź", "https://basketligakobiet.pl/druzyny/d/14288/widzew-lodz.html"]
  },
  "Élite 2": {
    "1874": ["Aix-Maurienne", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1874"],
    "1875": ["Antibes Sharks", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1875"],
    "1876": ["ADA Blois Basket 41", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1876"],
    "1877": ["Caen Basket Calvados", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1877"],
    "1878": ["Champagne Basket", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1878"],
    "1879": ["Denain-Voltaire", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1879"],
    "1880": ["ALM Évreux Basket", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1880"],
    "1930": ["Fos Provence Basket", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1930"],
    "1881": ["Alliance Sport Alsace", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1881"],
    "1882": ["Hyères-Toulon", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1882"],
    "1883": ["Stade Rochelais", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1883"],
    "1884": ["STB Le Havre", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1884"],
    "1885": ["Levallois Sporting Club Basket", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1885"],
    "1886": ["Nantes", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1886"],
    "1887": ["Orléans Loiret Basket", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1887"],
    "1888": ["Poitiers 86", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1888"],
    "1889": ["Béliers de Kemper", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1889"],
    "1890": ["Rouen", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1890"],
    "1891": ["Saint-Chamond Andrézieux-Bouthéon Basket", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1891"],
    "1893": ["JA Vichy", "https://api-prod.lnb.fr/teams/getRoster?team_external_id=1893"]
  },
  "VTB League": {
    "vtc0": ["Avtodor Saratov", "https://org.infobasket.su/Widget/TeamRoster/682?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc1": ["Enisey", "https://org.infobasket.su/Widget/TeamRoster/688?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc2": ["Zenit San Petersburgo", "https://org.infobasket.su/Widget/TeamRoster/2994?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc3": ["Lokomotiv Kuban", "https://org.infobasket.su/Widget/TeamRoster/2650?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc4": ["MBA Moscow", "https://org.infobasket.su/Widget/TeamRoster/2747?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc5": ["Parma Basket", "https://org.infobasket.su/Widget/TeamRoster/3059?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc6": ["Dynamo Vladivostok", "https://org.infobasket.su/Widget/TeamRoster/23358?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc7": ["Samara", "https://org.infobasket.su/Widget/TeamRoster/2792?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc8": ["UNICS Kazan", "https://org.infobasket.su/Widget/TeamRoster/697?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc9": ["Uralmash", "https://org.infobasket.su/Widget/TeamRoster/1390?format=json&compId=55613&lang=en&tag=vtb"],
    "vtc10": ["CSKA Moscow", "https://org.infobasket.su/Widget/TeamRoster/15?format=json&compId=55613&lang=en&tag=vtb"]
  }
};
for(const [l,clubs] of Object.entries(rosterPages)){
 clubIds[l]=Object.fromEntries(Object.entries(clubs).map(([id,[t]])=>[id,t]));
}
const lklList='https://en.lkl.lt/zaidejai';
function decodeText(s){
 return tidyName(s).replace(/&#(x[0-9a-f]+|[0-9]+);/gi,(_,v)=>{
   const n=parseInt(v.replace(/^x/i,''),/^x/i.test(v)?16:10);
   return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';
 }).replace(/&quot;/g,'"').replace(/&rsquo;/g,'’').replace(/&[a-z]+;/gi,' ');
}
function parseExtra(liga,team,h,url,listing){
 const people=[],seen=new Set();
 const add=(name,dt=false)=>{
   let n=decodeText(name||'').replace(/\s*\*+$/,'').trim(),key=n.toLowerCase();
   if(!n||seen.has(key)||n.length>120||!/[\p{L}]/u.test(n)||/[<>\x00-\x1f"\x60\\|;,]/.test(n))return;
   if(n===n.toUpperCase())n=n.toLowerCase().replace(/(^|[ '.-])(\p{L})/gu,(_,a,b)=>a+b.toUpperCase());
   seen.add(key);people.push({team,name:n,dt});
 };
 const rows=html=>html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)||[];
 const person=(p,dt=false)=>{if(p?.name&&p.surname)add(p.name+' '+p.surname,dt)};
 switch(liga){
  case 'LBA':{
   const r=JSON.parse(h);
   if(+r.team?.year!==2026||String(r.team.id)!==new URL(url).searchParams.get('id'))throw Error('Otra temporada o equipo');
   for(const p of r.players)if(+p.year===2026&&(!p.end_date||p.end_date>=new Date().toISOString().slice(0,10)))person(p);
   person(r.coach,true);break;
  }
  case 'Serie A2':{
   for(const m of h.matchAll(/<a\b[^>]*href="\/giocatore\/wp\/[^"]+"[^>]*>([^<]+)<\/a>/ig))add(m[1]);
   add(h.match(/>(?:Capo Allenatore|Head Coach|Coach)<\/td>\s*<td class="staff-name">([^<]+)/i)?.[1]||h.match(/spec--allenatore[^>]*>[\s\S]{1,250}?class="spec-value">([^<]+)/i)?.[1],true);break;
  }
  case 'BBL':{
   const s=h.match(/<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
   const r=JSON.parse(s).props.pageProps.seasonTeam;
   if(+r.seasonId!==2026||!url.endsWith('/'+r.teamId+'/2026'))throw Error('Otra temporada o equipo');
   for(const p of [...r.players,...r.coaches.filter(c=>c.isHeadCoach)])if(p.isActive&&p.isVisible&&p.firstName&&p.lastName)add(p.firstName+' '+p.lastName,!!p.isHeadCoach);
   break;
  }
  case 'ProA':{
   if(!/ - ProA - 2026/.test(h))throw Error('Otra temporada');
   for(const dt of [false,true]){
    const block=(dt?h.split(/>Trainerstab<\/h6>/i):h.split(/>Team<\/h6>/i))[1]?.split(/<\/table>/i)[0]||'';
    for(const r of rows(block)){
     const parts=Array.from(r.matchAll(/<a\b[^>]*href=['"]\/teams\/kader\/spieler\/\d+['"][^>]*>([\s\S]*?)<\/a>/gi),m=>m[1]);
     if(parts.length>=2&&(!dt||/>\s*Trainer\s*<\/td>/i.test(r)))add(parts.slice(0,2).join(' '),dt);
    }
   }break;
  }
  case 'ABA League':case 'ABA 2':{
   for(const r of rows(h)){
    const dt=/<td[^>]*>\s*Coach\s*<\/td>/i.test(r);
    if(!dt&&!/<td class="player_number"/i.test(r))continue;
    add(r.match(/href="\/player\/\d+\/26\/[12]\/[^"]+">\s*([^<>]+)<\/a>/i)?.[1],dt);
   }break;
  }
  case 'PLK':{
   const s=h.split('id="team-departures"')[0].split('</body>')[0];
   for(const m of s.matchAll(/href="\/zawodnicy\/\d+\/[^"]+">\s*<img alt="([^"]+)"/g))add(m[1]);
   const heads=[];
   for(const card of (s.split('>Trenerzy<')[1]||'').split('>Zawodnicy<')[0].split('shadow-card')){
    if(/>Trener<\/span>/.test(card))heads.push(card.match(/<img alt="([^"]+)"/)?.[1]);
   }
   if(heads.length===1)add(heads[0],true);break;
  }
  case '1 Liga Polska':case 'OBLK':{
   for(const r of rows(h.split('class="odeszli"')[0])){
    const m=r.match(/itemprop="givenName">([^<]+)<\/span>\s*<span itemprop="familyName">([^<]+)</i);
    if(m)add(m[1]+' '+m[2]);
    if(/<td>\s*Trener\s*<\/td>/i.test(r))add(r.match(/itemprop="coach">([^<]+)</)?.[1],true);
   }break;
  }
  case 'LKL':{
   for(const r of rows(listing)){
    if(r.includes('href="'+url+'"'))add(r.match(/class="player-title">([^<]+)/)?.[1]);
   }
   add(h.match(/Head coach\s*<\/div>\s*<div[^>]*>\s*([^<]+)/i)?.[1],true);break;
  }
  case 'NKL':{
   const table=h.split('Nebaigė sezono komandoje')[0].match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0]||'';
   for(const r of rows(table)){
    const dt=/Vyr\.\s*treneris/i.test(r);
    if(!dt&&!/nkl-roster-meta-right/.test(r))continue;
    const a=r.match(/<a\s+href=[^>]+>\s*([^<>]+)<\/a>/i);
    add(a?.[1],dt);
   }break;
  }
  case 'VTB League':{
   const a=JSON.parse(h);
   if(!url.includes('/'+a.TeamID+'?'))throw Error('Otro equipo');
   for(const r of [...a.Players,...a.Coaches.filter(c=>c.Post==='Head Coach')]){
    const p=r.PersonInfo;
    if(r.IsActive&&p?.PersonFirstNameEn&&p.PersonLastNameEn)add(p.PersonFirstNameEn+' '+p.PersonLastNameEn,r.Post==='Head Coach');
   }break;
  }
 }
 if(people.filter(p=>!p.dt).length<5||people.length>55||people.filter(p=>p.dt).length>1)throw Error('Lista incompleta o ambigua');
 return people;
}
function tidyName(text){
 return clean(text.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#0?39;|&apos;/g,"'"));
}
function parseClub(liga,team,h,url,listing){
 if(liga!=='Élite 2'&&Object.hasOwn(rosterPages,liga))return parseExtra(liga,team,h,url,listing);
 const people=[];
 const add=(name,dt=false)=>{if(name&&!people.some(p=>p.name===name))people.push({team,name,dt})};
 if(liga==='LNB Pro A'||liga==='Élite 2'){
   for(const p of JSON.parse(h).data||[])if(p.person?.first_name&&p.person.family_name)add(clean(p.person.first_name+' '+p.person.family_name));
 }else if(liga==='GBL'){
   for(const m of h.matchAll(/player-title-name[^>]+>\s*<span>([^<]+)<\/span><br\s*\/?>([^<]+)/gi)){
     add(tidyName(m[2]+' '+m[1]).toLowerCase().replace(/(^|[\s'’.-])(\p{L})/gu,(_,a,b)=>a+b.toUpperCase()));
   }
 }else{
   const block=h.split('Head Coach</div>')[1]||'';
   const head=block.split('Coaching Staff')[0].match(/<div class="box_role_data role_name">([\s\S]*?)<\/div>/);
   if(head)add(tidyName(head[1]),true);
   for(const a of block.matchAll(/<a href="player\.asp\?PlayerId=[^"]+">([\s\S]*?)<\/a>/gi)){
     const m=a[1].match(/<div class="box_role_data role_name en">([\s\S]*?)<\/div>/);
     if(m)add(tidyName(m[1]));
   }
 }
 if(people.length<5)throw Error('Plantilla incompleta');
 return people;
}
// Solo bajas expresas de jugadores con fecha. Un cambio de lista por sí solo no es un movimiento.
function publishedExits(liga,team,url,h){
 const result=[];
 const add=(name,date)=>{
   name=decodeText(name);
   if(!name||name.length>120||/[<>"\x60\\,;|]/.test(name)||date<'2026-05-01'||date>'2027-06-30'||date>new Date().toISOString().slice(0,10))return;
   result.push({team,name,kind:'Baja',dt:false,date,other:'',url});
 };
 if(liga==='PLK'){
   const part=(h.split('id="team-departures"')[1]||'').split('</ul>')[0];
   for(const row of part.match(/<li\b[^>]*>[\s\S]*?<\/li>/g)||[]){
     if(!row.includes('/zawodnicy/'))continue;
     const m=decodeText(row).match(/^(.+?) Rozwiązanie kontraktu:\s*(\d{2})\.(\d{2})\.(\d{4})$/);
     if(m)add(m[1],m[4]+'-'+m[3]+'-'+m[2]);
   }
 }else if(liga==='1 Liga Polska'||liga==='OBLK'){
   const s=(h.split('class="odeszli"')[1]||'').split('</p>')[0];
   for(const m of s.matchAll(/<strong>([^<]+)<\/strong>(?:<\/a>)?\s*\(zawodni(?:k|czka), (\d{4}-\d{2}-\d{2})\)/g))add(m[1],m[2]);
 }
 return result;
}
const recent=new Map();
async function refreshClubs(liga,query){
 const table=clubIds[liga],ids=[...new Set(String(query||'').split(',').filter(k=>Object.hasOwn(table,k)))];
 if(!ids.length)throw Error('Falta el club');
 let token;
 const deadline=Date.now()+17500,people=[],events=[],failed=[];
 if(liga==='LNB Pro A'||liga==='Élite 2'){
   token=JSON.parse(await get('https://lnb.fr/api/token')).token;
   if(!token)throw Error('LNB no disponible');
 }
 const listing=liga==='LKL'?await get(lklList):null;
 let i=0;
 async function worker(){
   while(i<ids.length){
     const id=ids[i++],team=table[id],k=liga+'/'+id;
     try{
       const cached=recent.get(k);
       if(cached&&Date.now()-cached.t<900000){people.push(...cached.rows);events.push(...cached.exits);continue}
       const url=rosterPages[liga]?.[id]?.[1]||(liga==='GBL'?'https://www.esake.gr/en/action/EsaketeamView?idteam='+id+'&mode=1':
         liga==='Winner League'?'https://basket.co.il/team.asp?TeamId='+id+'&lang=en':
         'https://api-prod.lnb.fr/teams/getRoster?team_external_id='+id);
       const left=deadline-Date.now();if(left<250)throw Error('Timeout');
       const r=await fetch(url,{headers:token?{Authorization:'Bearer '+token}:{},signal:AbortSignal.timeout(Math.min(left,9000))});
       if(!r.ok)throw Error('Error');
       const html=await r.text(),rows=parseClub(liga,team,html,url,listing);
       const exits=publishedExits(liga,team,url,html);events.push(...exits);
       recent.set(k,{t:Date.now(),rows,exits});people.push(...rows);
     }catch{failed.push(team)}
   }
 }
 await Promise.all(Array.from({length:Math.min(4,ids.length)},worker));
 return {people,failed,events,partial:true};
}

const cache=new Map();
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).end();
 const league=req.query.liga;
 if(typeof league!=='string'||(!['ACB','EuroLeague','EuroCup'].includes(league)&&!Object.hasOwn(clubIds,league)))return res.status(400).json({error:'Liga desconocida'});
 const auth=req.headers.authorization;
 if(!/^Bearer [^\s]+$/.test(auth||''))return res.status(401).json({error:'Inicia sesión'});
 const project=encodeURIComponent(process.env.FIREBASE_PROJECT_ID||'mercado-euroliga');
 try{
   const check=await fetch('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/apremiumUsers/admin_probe',{headers:{authorization:auth},redirect:'error',signal:AbortSignal.timeout(6000)});
   if(check.status!==200&&check.status!==404)return res.status(403).json({error:'Se requiere acceso de administrador'});
   if(Object.hasOwn(clubIds,league))return res.status(200).json(await refreshClubs(league,req.query.ids));
   let item=cache.get(league);
   if(!item||Date.now()-item.time>900000){
     const result=await collect(league);
     if(!result.people.length)throw Error('Sin registros');
     item={time:Date.now(),result};
     cache.set(league,item);
   }
   return res.status(200).json(item.result);
 }catch{return res.status(502).json({error:'No se pudo actualizar '+league+'. Se mantiene la última lista disponible.'})}
}
