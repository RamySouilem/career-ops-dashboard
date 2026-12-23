// The areas inside a country that the map can tell apart: ISO 3166-2 code, name, and the cities and
// spellings job ads use. "?" marks a name that is also something else (Cambridge, Georgia, Nice): it
// counts only when the ad names the country too. Countries not listed stay whole.
const LISTS = {
  DE: `BW Baden-Württemberg|Baden-Wuerttemberg|Stuttgart|Karlsruhe|Mannheim|Freiburg|Heidelberg|Ulm|Heilbronn|Tübingen|Konstanz|Ludwigsburg|Walldorf|Reutlingen|Pforzheim|Böblingen|Sindelfingen
BY Bavaria|Bayern|Munich|München|Muenchen|Nuremberg|Nürnberg|Nuernberg|Augsburg|Regensburg|Würzburg|Ingolstadt|Erlangen|Fürth|Bamberg|Bayreuth|Gilching|Garching|Vaterstetten|Traunstein|Poing|Passau|Landshut|Rosenheim|Unterföhring|Ismaning|Mittelfranken
BE Berlin
BB Brandenburg|Potsdam|Cottbus
HB Bremen|Bremerhaven
HH Hamburg
HE Hesse|Hessen|Frankfurt|Wiesbaden|Darmstadt|Kassel|Offenbach|Eschborn|Bad Homburg|Gießen|Marburg|Fulda
MV Mecklenburg-Western Pomerania|Mecklenburg-Vorpommern|Rostock|Schwerin|Greifswald|Stralsund
NI Lower Saxony|Niedersachsen|Hanover|Hannover|Braunschweig|Göttingen|Wolfsburg|Oldenburg|Osnabrück|Hildesheim|Lüneburg
NW North Rhine-Westphalia|Nordrhein-Westfalen|NRW|Cologne|Köln|Koeln|Düsseldorf|Dusseldorf|Duesseldorf|Dortmund|Essen|Bonn|Münster|Aachen|Bochum|Bielefeld|Paderborn|Duisburg|Wuppertal|Siegburg|Leverkusen|Gütersloh|Krefeld|Neuss
RP Rhineland-Palatinate|Rheinland-Pfalz|Mainz|Koblenz|Trier|Kaiserslautern|Ludwigshafen|Montabaur
SL Saarland|Saarbrücken
SN Saxony|Sachsen|Dresden|Leipzig|Chemnitz
ST Saxony-Anhalt|Sachsen-Anhalt|Magdeburg|?Halle
SH Schleswig-Holstein|?Kiel|Lübeck|Flensburg
TH Thuringia|Thüringen|Erfurt|Jena|Weimar|Ilmenau`,
  NL: `DR Drenthe|Assen|Emmen
FL Flevoland|Almere|Lelystad
FR Friesland|Fryslân|Leeuwarden
GE Gelderland|Arnhem|Nijmegen|Apeldoorn|Wageningen
GR Groningen
LI ?Limburg|Maastricht|Venlo|Heerlen
NB North Brabant|Noord-Brabant|Eindhoven|Tilburg|Breda|Den Bosch|'s-Hertogenbosch|Veldhoven|Helmond
NH North Holland|Noord-Holland|Amsterdam|Haarlem|Hoofddorp|Hilversum|Schiphol|Alkmaar|Zaandam|Amstelveen|Diemen
OV Overijssel|Enschede|Zwolle|Deventer|Hengelo
UT Utrecht|Amersfoort|Nieuwegein|Zeist|Bunnik|Veenendaal
ZE Zeeland|Middelburg|Vlissingen
ZH South Holland|Zuid-Holland|Rotterdam|The Hague|Den Haag|Delft|Leiden|Rijswijk|Gouda|Dordrecht|Zoetermeer`,
  PL: `DS Lower Silesia|Lower Silesian|Dolnośląskie|Wrocław|Wroclaw|Jelenia Góra|Legnica|Wałbrzych
KP Kuyavia-Pomerania|Kuyavian-Pomeranian|Kujawsko-Pomorskie|Bydgoszcz|Toruń|Torun
LD Łódź|Łódzkie|Lodz
LU Lublin|Lubelskie
LB Lubusz|Lubuskie|Zielona Góra|Gorzów Wielkopolski
MA Lesser Poland|Małopolskie|Małopolska|Krakow|Kraków|Cracow|Tarnów
MZ Masovia|Masovian|Mazowieckie|Warsaw|Warszawa|Radom|Płock
OP Opole|Opolskie
PK Subcarpathia|Subcarpathian|Podkarpackie|Rzeszów|Rzeszow|Mielec
PD Podlaskie|Podlachia|Białystok|Bialystok|Suwałki
PM Pomerania|Pomeranian|Pomorskie|Gdańsk|Gdansk|Gdynia|Sopot|Trójmiasto|Tricity
SL Silesia|Silesian|Śląskie|Katowice|Gliwice|Częstochowa|Bielsko-Biała|Zabrze|Tychy|Sosnowiec
SK Holy Cross|Świętokrzyskie|Kielce
WN Warmia-Masuria|Warmian-Masurian|Warmińsko-Mazurskie|Olsztyn
WP Greater Poland|Wielkopolskie|Wielkopolska|Poznań|Poznan|Piła|Kalisz
ZP West Pomerania|West Pomeranian|Zachodniopomorskie|Szczecin|Koszalin`,
  FR: `ARA Auvergne-Rhône-Alpes|Lyon|Grenoble|Clermont-Ferrand|Saint-Étienne|Annecy|Villeurbanne|Aubière|Eybens|Chambéry
BFC Burgundy-Franche-Comté|Bourgogne-Franche-Comté|Dijon|Besançon|Belfort
BRE Brittany|Bretagne|Rennes|?Brest|Guipavas|Cesson-Sévigné|Saint-Jacques-de-la-Lande|Lannion|Vannes|Quimper|Lorient
CVL Centre-Val de Loire|Orléans|?Orleans|?Tours|Blois|Bourges
COR Corsica|Corse|Ajaccio|Bastia
GES Grand Est|Strasbourg|Reims|Metz|?Nancy|Mulhouse|Obernai|Troyes
HDF Hauts-de-France|Lille|Villeneuve-d'Ascq|Roubaix|Amiens|Tourcoing|Valenciennes|Croix
IDF Île-de-France|Ile-de-France|Paris|Courbevoie|Issy-les-Moulineaux|Puteaux|La Défense|Boulogne-Billancourt|Levallois-Perret|?Saint-Denis|Châtillon|Melun|Nanterre|Montrouge|Neuilly-sur-Seine|Versailles|Massy|Malakoff|Clichy|Montreuil
NOR Normandy|Normandie|Rouen|Caen|Le Havre|Cherbourg|Cherbourg-en-Cotentin
NAQ Nouvelle-Aquitaine|Bordeaux|Limoges|Poitiers|La Rochelle|Mérignac|Niort|Bayonne|Pessac
OCC Occitanie|Occitania|Toulouse|Montpellier|Nîmes|Perpignan|Blagnac|Labège
PDL Pays de la Loire|Nantes|Angers|Le Mans|Laval|Carquefou|Saint-Nazaire|Saint-Herblain
PAC Provence-Alpes-Côte d'Azur|Marseille|Aix-en-Provence|?Nice|Toulon|Sophia Antipolis|Sophia-Antipolis|Cannes|Avignon`,
  GB: `NE North East England|Newcastle|Sunderland|?Durham|Middlesbrough
NW North West England|Manchester|Liverpool|Salford|Chester|Preston|Warrington|Stockport
YH Yorkshire|Leeds|Sheffield|?York|Bradford|Hull
EM East Midlands|Nottingham|Leicester|?Derby|Northampton|?Lincoln
WM West Midlands|?Birmingham|Coventry|Wolverhampton
EE East of England|?Cambridge|Norwich|Ipswich|Ely|Stevenage|Chelmsford|Luton
LN London
SE South East England|?Oxford|?Reading|Brighton|Southampton|Portsmouth|Guildford|Milton Keynes|Slough|?Canterbury
SW South West England|Bristol|?Bath|Exeter|?Plymouth|Bournemouth|Cheltenham|Swindon
SCT Scotland|Edinburgh|Glasgow|Aberdeen|Dundee|Stirling
WLS Wales|Cardiff|Swansea|?Newport
NIR Northern Ireland|Belfast|Londonderry|Derry`,
  ES: `AN Andalusia|Andalucía|Andalucia|Málaga|Malaga|Seville|Sevilla|?Granada|?Córdoba|Cádiz|Almería
AR Aragon|Aragón|Zaragoza|Huesca|Teruel
AS Asturias|Oviedo|Gijón
CN Canary Islands|Canarias|Las Palmas|Tenerife
CB Cantabria|?Santander
CL Castile and León|Castilla y León|Valladolid|?León|Salamanca|Burgos
CM Castilla-La Mancha|?Toledo|Albacete
CT Catalonia|Catalunya|Cataluña|Barcelona|Girona|Tarragona|Lleida|Sant Cugat del Vallès|Sant Cugat|Sabadell|Terrassa
EX Extremadura|Badajoz|Cáceres
GA Galicia|A Coruña|Vigo|Santiago de Compostela
IB Balearic Islands|Illes Balears|Baleares|Palma de Mallorca|Mallorca|Ibiza
RI La Rioja|Logroño
MD Madrid|Alcobendas|Pozuelo de Alarcón|Las Rozas|Getafe|Tres Cantos
MC Murcia|?Cartagena
NC Navarre|Navarra|Pamplona
PV Basque Country|País Vasco|Euskadi|Bilbao|San Sebastián|San Sebastian|Donostia|Vitoria-Gasteiz
VC Valencian Community|Comunitat Valenciana|Valencia|Alicante|Castellón|Elche`,
  CH: `AG Aargau|Aarau|?Baden|Wettingen|Lenzburg
AR Appenzell Outer Rhodes|Appenzell Ausserrhoden|Herisau
AI Appenzell Inner Rhodes|Appenzell Innerrhoden
BL Basel-Country|Basel-Landschaft|Liestal|Allschwil|Muttenz
BS Basel-City|Basel-Stadt|Basel
BE Bern|Berne|Biel|Thun
FR ?Fribourg
GE Geneva|Genève|Genf|Carouge
GL Glarus
GR Grisons|Graubünden|Chur|Davos
JU ?Jura|Delémont
LU Lucerne|Luzern
NE Neuchâtel
NW Nidwalden|Stans
OW Obwalden|Sarnen
SG St. Gallen|St.Gallen|Sankt Gallen|Rapperswil
SH Schaffhausen
SZ Schwyz|Pfäffikon
SO Solothurn|Olten
TG Thurgau|Frauenfeld
TI Ticino|Lugano|Bellinzona|Manno
UR ?Uri|Altdorf
VS Valais|Wallis|?Sion
VD Vaud|Lausanne|Nyon|Montreux|Ecublens
ZG Zug|Baar|Rotkreuz
ZH Zurich|Zürich|Winterthur|Kloten|Dübendorf|Schlieren|Opfikon|Glattbrugg`,
  SE: `K Blekinge|Karlskrona
W Dalarna|Falun|Borlänge
I Gotland|Visby
X Gävleborg|Gävle
N Halland|Halmstad
Z Jämtland|Östersund
F Jönköping
H Kalmar
G Kronoberg|Växjö
BD Norrbotten|Luleå
T Örebro
E Östergötland|Linköping|Norrköping
M Skåne|Scania County|Malmö|Malmo|Lund|Helsingborg
D Södermanland|Eskilstuna|Nyköping
AB Stockholm|Södertälje|Solna|Kista|Sundbyberg|Nacka
C Uppsala
S Värmland|Karlstad
AC Västerbotten|Umeå|Skellefteå
Y Västernorrland|Sundsvall
U Västmanland|Västerås
O Västra Götaland|Gothenburg|Göteborg|Borås|Trollhättan|Mölndal`,
  IT: `65 Abruzzo|Pescara|L'Aquila
77 Basilicata|Potenza
78 Calabria|Cosenza
72 Campania|Naples|Napoli|Salerno
45 Emilia-Romagna|Bologna|?Parma|Modena|Reggio Emilia
36 Friuli-Venezia Giulia|Trieste|Udine
62 Lazio|Rome|Roma
42 Liguria|Genoa|Genova
25 Lombardy|Lombardia|Milan|Milano|Bergamo|Brescia|Monza
57 Marche|Ancona
67 Molise|Campobasso
21 Piedmont|Piemonte|Turin|Torino|Ivrea
75 Apulia|Puglia|Bari|Lecce
88 Sardinia|Sardegna|Cagliari
82 Sicily|Sicilia|Palermo|Catania
52 Tuscany|Toscana|Florence|Firenze|Pisa
32 Trentino-South Tyrol|Trentino-Alto Adige|?Trento|Bolzano
55 Umbria|Perugia
23 Aosta Valley|Valle d'Aosta
34 Veneto|Venice|Venezia|Verona|Padua|Padova|Treviso|Vicenza`,
  AT: `1 Burgenland|Eisenstadt
2 Carinthia|Kärnten|Klagenfurt|Villach
3 Lower Austria|Niederösterreich|St. Pölten|Wiener Neustadt
4 Upper Austria|Oberösterreich|Linz|Wels|Hagenberg
5 Salzburg
6 Styria|Steiermark|Graz
7 Tyrol|Tirol|Innsbruck
8 Vorarlberg|Bregenz|Dornbirn
9 Vienna|Wien`,
  BE: `BRU Brussels|Brussel|Bruxelles
VLG Flanders|Vlaanderen|Antwerp|Antwerpen|Ghent|Gent|Leuven|Bruges|Brugge|Mechelen|Hasselt|Kortrijk|Lichtervelde|Zaventem|Diegem
WAL Wallonia|Wallonie|Liège|Namur|Charleroi|Mons|Louvain-la-Neuve`,
  DK: `84 Greater Copenhagen|Copenhagen|Hovedstaden|København|Kopenhagen|Ballerup|Lyngby
82 Central Denmark|Midtjylland|Aarhus|Århus|Herning
81 North Denmark|Nordjylland|Aalborg
85 Zealand|Sjælland|Roskilde
83 Southern Denmark|Syddanmark|Odense|Kolding|Esbjerg|Billund`,
  PT: `01 Aveiro
02 Beja
03 Braga|Guimarães
04 Bragança
05 Castelo Branco
06 Coimbra
07 Évora
08 Faro|Algarve
09 Guarda
10 Leiria
11 Lisbon|Lisboa|Oeiras|Cascais|Sintra
12 Portalegre
13 Porto|Matosinhos|Vila Nova de Gaia|Maia
14 Santarém
15 Setúbal|Almada
16 Viana do Castelo
17 Vila Real
18 Viseu
20 Azores|Açores|Ponta Delgada
30 Madeira|Funchal`,
  IE: `C Connacht|Galway|Sligo|Mayo|Roscommon|Leitrim
L Leinster|Dublin|Kildare|Kilkenny|Wicklow|Meath|Louth|Dundalk|Leixlip|Athlone
M Munster|Cork|Limerick|?Waterford|Kerry|Tipperary|Shannon
U Ulster|Donegal|Letterkenny|Monaghan|Cavan`,
  US: `AL Alabama|Huntsville
AK Alaska|Anchorage
AZ Arizona|Phoenix|Scottsdale|Tempe|Tucson
AR Arkansas|Bentonville|Little Rock
CA California|San Francisco|SF|Bay Area|Los Angeles|San Diego|San Jose|Palo Alto|Mountain View|Sunnyvale|Santa Clara|San Mateo|Menlo Park|Cupertino|Redwood City|Oakland|Berkeley|Irvine|Santa Monica|Sacramento|Marin County|South San Francisco
CO Colorado|Denver|Boulder
CT Connecticut|Hartford|Stamford
DE Delaware|Wilmington
DC Washington DC|Washington, DC|Washington D.C.|Washington, D.C.|District of Columbia
FL Florida|Miami|Orlando|Tampa|Jacksonville
GA ?Georgia|Atlanta
HI Hawaii|Honolulu
ID Idaho|Boise
IL Illinois|Chicago|Deerfield
IN Indiana|Indianapolis
IA Iowa|Des Moines
KS Kansas
KY Kentucky|Louisville
LA Louisiana|New Orleans
ME ?Maine
MD Maryland|Baltimore|Bethesda
MA Massachusetts|Boston|Waltham|Somerville
MI Michigan|Detroit|Ann Arbor
MN Minnesota|Minneapolis
MS Mississippi
MO Missouri|St. Louis|Kansas City
MT ?Montana|Bozeman
NE Nebraska|Omaha
NV Nevada|Las Vegas|Reno
NH New Hampshire
NJ New Jersey|Jersey City|Hoboken|Newark
NM New Mexico|Albuquerque
NY New York|NYC|NY|Brooklyn|Manhattan|?Queens
NC North Carolina|Raleigh|Charlotte|?Durham
ND North Dakota|Fargo
OH Ohio|Cleveland|Cincinnati
OK Oklahoma|Tulsa
OR Oregon|?Portland
PA Pennsylvania|Philadelphia|Pittsburgh
RI Rhode Island|?Providence
SC South Carolina|?Charleston
SD South Dakota|Sioux Falls
TN Tennessee|Nashville|Memphis
TX Texas|Austin|Dallas|Houston|Plano|San Antonio
UT Utah|Salt Lake City|Lehi
VT Vermont|Burlington
VA Virginia|McLean|Arlington|Reston
WA ?Washington|Seattle|Bellevue|Redmond|Kirkland
WV West Virginia
WI Wisconsin|Milwaukee
WY Wyoming|Laramie`,
  CA: `AB Alberta|Calgary|Edmonton
BC British Columbia|Vancouver|Burnaby
MB Manitoba|Winnipeg
NB New Brunswick|Fredericton|Moncton
NL Newfoundland and Labrador|Newfoundland|Labrador
NS Nova Scotia|Halifax
NT Northwest Territories|Yellowknife
NU Nunavut
ON Ontario|Toronto|Ottawa|Waterloo|Mississauga|?Hamilton|?Kitchener
PE Prince Edward Island
QC Quebec|Québec|Montreal|Montréal
SK Saskatchewan|Saskatoon|?Regina
YT Yukon|Whitehorse`,
};

/** 'DE-BY' → { name: 'Bavaria', words: the spellings that settle it, soft: the "?" ones } */
export const REGIONS = new Map(Object.entries(LISTS).flatMap(([country, list]) => list.split('\n').map((line) => {
  const [, code, rest] = line.match(/^(\S+) (.+)$/), all = rest.split('|');
  return [`${country}-${code}`, { name: all[0].replace('?', ''), words: all.filter((w) => w[0] !== '?'), soft: all.filter((w) => w[0] === '?').map((w) => w.slice(1)) }];
})));
