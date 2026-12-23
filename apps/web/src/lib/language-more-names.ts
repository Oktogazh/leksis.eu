// Names, in 9 languages (en, fr, es, pt, it, de, nl, ru, ar), of the languages Chrome has no name for: about three in four of
// language-list.ts, most of them small. Loaded only when someone searches (language-search.ts).
// Made from Node's Intl.DisplayNames, CLDR 49.0. Unicode License v3 (public/unicode-license.txt).
const DATA = `
aa:Afar|afar|афарский|الأفارية
ab:Abkhazian|abkhaze|abjasio|abcázio|abcaso|Abchasisch|Abchazisch|абхазский|الأبخازية
ace:Acehnese|aceh|achenés|achém|accinese|Aceh|Atjehs|ачехский|الأتشينيزية
ach:Acoli|acoli|acioli|Acholi|Akoli|ачоли|الأكولية
ada:Adangme|adangme|адангме|الأدانجمية
ady:Adyghe|adyguéen|adigué|adigue|adyghe|Adygeisch|Adygees|адыгейский|الأديغة
ae:Avestan|avestique|avéstico|avestan|Avestisch|авестийский|الأفستية
aeb:Tunisian Arabic|arabe tunisien|arabo tunisino|Tunesisches Arabisch|Tunesisch Arabisch
afh:Afrihili|afrihili|африхили|الأفريهيلية
agq:Aghem|aghem|агем|الأغم
ain:Ainu|aïnou|ainu|Aino|айнский|الآينوية
ak:Akan|akan|акан|الأكانية
akk:Akkadian|akkadien|acadio|acadiano|accado|Akkadisch|аккадский|الأكادية
akz:Alabama|alabama
ale:Aleut|aléoute|aleutiano|aleúte|aleuto|Aleutisch|Aleoetisch|алеутский|الأليوتية
aln:Gheg Albanian|guègue|albanese ghego|Gegisch
alt:Southern Altai|altaï du Sud|altái meridional|altai meridional|altai meridionale|Süd-Altaisch|Zuid-Altaïsch|южноалтайский|الألطائية الجنوبية
ang:Old English|ancien anglais|inglés antiguo|inglês arcaico|inglese antico|Altenglisch|Oudengels|староанглийский|الإنجليزية القديمة
ann:Obolo|obolo|оболо|أوبلو
anp:Angika|angika|ангика|الأنجيكا
apw:Western Apache
arc:Aramaic|araméen|arameo|aramaico|Aramäisch|Aramees|арамейский|الآرامية
arn:Mapuche|mapuche|mapudungun|Mapudungun|мапуче|المابودونغونية
aro:Araona|araona
arp:Arapaho|arapaho|арапахо|الأراباهو
arq:Algerian Arabic|arabe algérien|arabo algerino|Algerisches Arabisch|Algerijns Arabisch
ars:Najdi Arabic|arabe najdi|árabe najdí|árabe négede|arabo najd|Arabisch (Nadschd)|Nadjdi-Arabisch|недждийский арабский|اللهجة النجدية
arw:Arawak|arawak|arahuaco|arauaqui|aruaco|аравакский|الأراواكية
ary:Moroccan Arabic|arabe marocain|arabo marocchino|Marokkanisches Arabisch|Marokkaans Arabisch
arz:Egyptian Arabic|arabe égyptien|arabo egiziano|Ägyptisches Arabisch|Egyptisch Arabisch
asa:Asu|asu|асу|الآسو
ase:American Sign Language|langue des signes américaine|lingua dei segni americana|Amerikanische Gebärdensprache|Amerikaanse Gebarentaal
atj:Atikamekw|atikamekw|атикамек|الأتيكاميكو
av:Avaric|avar|avárico|avaro|Awarisch|Avarisch|аварский|الأوارية
avk:Kotava|kotava
awa:Awadhi|awadhi|avadhi|авадхи|الأوادية
ba:Bashkir|bachkir|baskir|bashkir|baschiro|Baschkirisch|Basjkiers|башкирский|الباشكيرية
bal:Baluchi|baloutchi|baluchi|balúchi|beluci|Belutschisch|Beloetsji|белуджский|البلوشية
ban:Balinese|balinais|balinés|balinês|balinese|Balinesisch|Balinees|балийский|البالينية
bar:Bavarian|bavarois|bavarese|Bairisch|Beiers
bas:Basaa|bassa|basaa|basa|Bassa|Basa|баса|الباسا
bax:Bamun|bamoun|bamún|bamum|bamun|Bamoun|бамум|بامن
bbc:Batak Toba|batak toba
bbj:Ghomala|ghomalaʼ|ghomala|ghomala’|Ghomala’|гомала|لغة الغومالا
bej:Beja|bedja|beja|begia|Bedauye|беджа|البيجا
bem:Bemba|bemba|wemba|бемба|البيمبا
bew:Betawi|betawi|Bataviaans
bez:Bena|bena|бена|بينا
bfd:Bafut|bafut|бафут|لغة البافوت
bfq:Badaga|badaga
bgc:Haryanvi|haryanvi|hariani|харианви|الهارينفية
bgn:Western Balochi|baloutchi occidental|baluchi occidental|balúchi ocidental|beluci occidentale|Westliches Belutschi|Westers Beloetsji|западный белуджский|البلوشية الغربية
bh:Bhojpuri|bhodjpouri|bhoyapurí|bhojpuri|Bhodschpuri|бходжпури|البهوجبورية
bho:Bhojpuri|bhodjpouri|bhoyapurí|bhojpuri|Bhodschpuri|бходжпури|البهوجبورية
bi:Bislama|bichelamar|bislama|bislamá|бислама|البيسلامية
bik:Bikol|bikol|bicol|бикольский|البيكولية
bin:Bini|bini|бини|البينية
bjn:Banjar|banjar|Banjaresisch
bkm:Kom|kom|ком|لغة الكوم
bla:Siksiká|siksika|Blackfoot|Siksika|сиксика|السيكسيكية
blo:Anii|anii|ании|الآنية
blt:Tai Dam
bm:Bambara|bambara|бамбара|البامبارا
bo:Tibetan|tibétain|tibetano|Tibetisch|Tibetaans|тибетский|التبتية
bpy:Bishnupriya|bishnupriya
bqi:Bakhtiari|bakhtiari|Bachtiarisch
bra:Braj|braj|Braj-Bhakha|брауи|البراجية
brh:Brahui|brahoui|brahui
brx:Bodo|bodo|бодо|البودو
bss:Akoose|akoose|акоосе|أكوس
bua:Buriat|bouriate|buriato|buriat|Burjatisch|Boerjatisch|бурятский|البرياتية
bug:Buginese|bugi|buginés|buginês|Buginesisch|Buginees|бугийский|البجينيزية
bum:Bulu|boulou|bulu|булу|لغة البولو
byn:Blin|blin|билин|البلينية
byv:Medumba|médumba|medumba|медумба|لغة الميدومبا
cad:Caddo|caddo|каддо|الكادو
car:Carib|caribe|caribico|Karibisch|Caribisch|кариб|الكاريبية
cay:Cayuga|cayuga|кайюга|الكايوجية
cch:Atsam|atsam|атсам|الأتسام
ccp:Chakma|changma kodha|chakma|чакма|تشاكما
ce:Chechen|tchétchène|checheno|ceceno|Tschetschenisch|Tsjetsjeens|чеченский|الشيشانية
cgg:Chiga|kiga|chiga|Rukiga|кига|تشيغا
ch:Chamorro|chamorro|чаморро|التشامورو
chb:Chibcha|chibcha|чибча|التشيبشا
chg:Chagatai|tchaghataï|chagatái|chagatai|ciagataico|Tschagataisch|чагатайский|التشاجاتاي
chk:Chuukese|chuuk|trukés|chuukese|Chuukesisch|Chuukees|чукотский|التشكيزية
chm:Mari|mari|marí|марийский|الماري
chn:Chinook Jargon|jargon chinook|jerga chinuk|jargão Chinook|gergo chinook|Chinook|чинук жаргон|الشينوك جارجون
cho:Choctaw|choctaw|чоктавский|الشوكتو
chp:Chipewyan|chipewyan|чипевьян|الشيباوايان
chy:Cheyenne|cheyenne|cheyene|cheiene|шайенский|الشايان
cic:Chickasaw
clc:Chilcotin|chilcotin|чилкотин|تسيلكوتين
cop:Coptic|copte|copto|copta|Koptisch|коптский|القبطية
cps:Capiznon|capiznon
cr:Cree|cree|кри|الكرى
crg:Michif|mitchif|michif|métchif|мичиф|الميتشيف
crh:Crimean Tatar|tatar de Crimée|tártaro de Crimea|tártara da Crimeia|turco crimeo|Krimtatarisch|Krim-Tataars|крымско-татарский|لغة تتار القرم
crj:Southern East Cree|cri de l’Est (dialecte du Sud)|cree suroriental|cree do sudeste|cree sud-orientale|Südost-Cree|Zuidoost-Cree|юго-восточный кри|الكري الجنوب شرقية
crk:Plains Cree|cri des plaines|cree de las llanuras|cree das planícies|cree delle pianure|Plains-Cree|равнинный кри|البلينز-كري
crl:Northern East Cree|cri de l’Est (dialecte du Nord)|cree nororiental|cree do nordeste|cree nord-orientale|Noordoost-Cree|северо-восточный кри|الكري شمال الشرقية
crm:Moose Cree|cri de Moose|cree moose|moose cree|мусский кри|الموس-كري
crr:Carolina Algonquian|algonquin de Caroline|algonquino de Carolina|algonquiano Carolina|algonchino della Carolina|Carolina-Algonkin|Carolina Algonkisch|каролинский алгонкинский|الألغونكوية كارولينا
crs:Seselwa Creole French|créole seychellois|criollo seychelense|crioulo francês seichelense|creolo delle Seychelles|Seychellenkreol|Seychellencreools|сейшельский креольский|الفرنسية الكريولية السيشيلية
csb:Kashubian|kachoube|casubio|kashubian|Kaschubisch|Kasjoebisch|кашубский|الكاشبايان
csw:Swampy Cree|cri des marais|cree de los pantanos|cree swampy|cree delle paludi|болотный кри|السوامبي-كري
cu:Church Slavic|slavon d’église|eslavo eclesiástico|slavo ecclesiastico|Kirchenslawisch|Kerkslavisch|церковнославянский|سلافية كنسية
cv:Chuvash|tchouvache|chuvasio|tchuvache|ciuvascio|Tschuwaschisch|Tsjoevasjisch|чувашский|التشوفاشي
dak:Dakota|dakota|dacota|дакота|الداكوتا
dar:Dargwa|dargwa|dargva|Darginisch|даргинский|الدارجوا
dav:Taita|taita|таита|تيتا
del:Delaware|delaware|делаварский|الديلوير
den:Slave|esclave|slave|Slavey|слейви|السلافية
dgr:Dogrib|dogrib|догриб|الدوجريب
din:Dinka|dinka|dinca|динка|الدنكا
dje:Zarma|zarma|джерма|الزارمية
dsb:Lower Sorbian|bas-sorabe|bajo sorbio|baixo sorábio|basso sorabo|Niedersorbisch|Nedersorbisch|нижнелужицкий|صوربيا السفلى
dtp:Central Dusun|dusun central|dusun centrale|Zentral-Dusun|Dusun
dua:Duala|douala|duala|дуала|الديولا
dum:Middle Dutch|moyen néerlandais|neerlandés medio|holandês médio|olandese medio|Mittelniederländisch|Middelnederlands|средненидерландский|الهولندية الوسطى
dv:Divehi|maldivien|divehi|Dhivehi|мальдивский|المالديفية
dyo:Jola-Fonyi|diola-fogny|jola-fonyi|jola-fony|Diola|диола-фоньи|جولا فونيا
dyu:Dyula|dioula|diula|diúla|диула|الدايلا
dz:Dzongkha|dzongkha|dzonga|дзонг-кэ|دزونكا
dzg:Dazaga|dazaga|даза|القرعانية
ebu:Embu|embu|эмбу|إمبو
ee:Ewe|éwé|ewé|ewe|эве|الإيوي
efi:Efik|éfik|efik|efique|эфик|الإفيك
egl:Emilian|émilien|emiliano|Emilianisch|Emiliano
egy:Ancient Egyptian|égyptien ancien|egipcio antiguo|egípcio arcaico|egiziano antico|Ägyptisch|Oudegyptisch|древнеегипетский|المصرية القديمة
eka:Ekajuk|ékadjouk|ekajuk|ekajuka|экаджук|الإكاجك
elx:Elamite|élamite|elamita|elamite|elamitico|Elamisch|Elamitisch|эламский|الإمايت
enm:Middle English|moyen anglais|inglés medio|inglês médio|inglese medio|Mittelenglisch|Middelengels|среднеанглийский|الإنجليزية الوسطى
esu:Central Yupik|youpik central|yupik centrale|Zentral-Alaska-Yupik|Yupik
ewo:Ewondo|éwondo|ewondo|эвондо|الإيوندو
ext:Extremaduran|estrémègne|estremegno|Extremadurisch|Extremeens
fan:Fang|fang|fangue|Pangwe|фанг|الفانج
fat:Fanti|fanti|фанти|الفانتي
ff:Fula|peul|fula|fulah|Ful|Fulah|фулах|الفولانية
fit:Tornedalen Finnish|finnois tornédalien|finlandese del Tornedalen|Meänkieli|Tornedal-Fins
fj:Fijian|fidjien|fiyiano|fijiano|figiano|Fidschi|Fijisch|фиджи|الفيجية
fon:Fon|fon|fom|фон|الفون
frc:Cajun French|français cadien|francés cajún|francês cajun|francese cajun|Cajun|Cajun-Frans|каджунский французский|الفرنسية الكاجونية
frm:Middle French|moyen français|francés medio|francês médio|francese medio|Mittelfranzösisch|Middelfrans|среднефранцузский|الفرنسية الوسطى
fro:Old French|ancien français|francés antiguo|francês arcaico|francese antico|Altfranzösisch|Oudfrans|старофранцузский|الفرنسية القديمة
frp:Arpitan|francoprovençal|francoprovenzale|Frankoprovenzalisch|Arpitaans
frr:Northern Frisian|frison septentrional|frisón septentrional|frísio setentrional|frisone settentrionale|Nordfriesisch|Noord-Fries|северный фризский|الفريزينية الشمالية
frs:Eastern Frisian|frison oriental|frisón oriental|frisão oriental|frisone orientale|Ostfriesisch|Oost-Fries|восточный фризский|الفريزينية الشرقية
fur:Friulian|frioulan|friulano|Friaulisch|Friulisch|фриульский|الفريلايان
gaa:Ga|ga|га|الجا
gag:Gagauz|gagaouze|gagauzo|gagauz|Gagausisch|Gagaoezisch|гагаузский|الغاغوز
gan:Gan Chinese|gan|chino gan|Gan|Ganyu|гань|الغان الصينية
gay:Gayo|gayo|гайо|الجايو
gba:Gbaya|gbaya|gbaia|гбая|الجبيا
gbz:Zoroastrian Dari|dari zoroastrien|dari zoroastriano|Gabri|Zoroastrisch Dari
gez:Geez|guèze|geez|Ge’ez|геэз|الجعزية
gil:Gilbertese|gilbertin|gilbertés|gilbertês|gilbertese|Kiribatisch|Gilbertees|гилбертский|لغة أهل جبل طارق
glk:Gilaki|gilaki
gmh:Middle High German|moyen haut-allemand|alto alemán medio|alto alemão médio|tedesco medio alto|Mittelhochdeutsch|Middelhoogduits|средневерхненемецкий|الألمانية العليا الوسطى
goh:Old High German|ancien haut allemand|alto alemán antiguo|alemão arcaico alto|tedesco antico alto|Althochdeutsch|Oudhoogduits|древневерхненемецкий|الألمانية العليا القديمة
gon:Gondi|gondi|гонди|الجندي
gor:Gorontalo|gorontalo|Mongondou|горонтало|الجورونتالو
got:Gothic|gotique|gótico|gotico|Gotisch|Gothisch|готский|القوطية
grb:Grebo|grebo|гребо|الجريبو
grc:Ancient Greek|grec ancien|griego antiguo|grego arcaico|greco antico|Altgriechisch|Oudgrieks|древнегреческий|اليونانية القديمة
gsw:Swiss German|suisse allemand|alemán suizo|alemão (Suíça)|tedesco svizzero|Schweizerdeutsch|Zwitserduits|швейцарский немецкий|الألمانية السويسرية
guc:Wayuu|wayuu|Wayúu
gur:Frafra|gurenne|Farefare|Gurune
guz:Gusii|gusii|гусии|الغيزية
gv:Manx|mannois|manés|manx|mannese|мэнский|المنكية
gwi:Gwichʼin|gwichʼin|kutchin|Kutchin|гвичин|غوتشن
hai:Haida|haïda|haida|хайда|الهيدا
hak:Hakka Chinese|hakka|chino hakka|hacá|Hakka|хакка|الهاكا الصينية
hax:Southern Haida|haïda du Sud|haida meridional|haida do sul|haida meridionale|Süd-Haida|Zuid-Haida|южный хайда|هايدا الجنوبية
hif:Fiji Hindi|hindi fidjien|hindi figiano|Fidschi-Hindi|Fijisch Hindi
hil:Hiligaynon|hiligaynon|ilongo|хилигайнон|الهيليجينون
hit:Hittite|hittite|hitita|Hethitisch|Hettitisch|хеттский|الحثية
hnj:Hmong Njua
ho:Hiri Motu|hiri motu|Hiri-Motu|хиримоту|الهيري موتو
hsb:Upper Sorbian|haut-sorabe|alto sorbio|alto sorábio|alto sorabo|Obersorbisch|Oppersorbisch|верхнелужицкий|الصوربية العليا
hsn:Xiang Chinese|xiang|chino xiang|Xiang|Xiangyu|сян|شيانغ الصينية
hup:Hupa|hupa|хупа|الهبا
hur:Halkomelem|halkomelem|халкомелем|الهالكوميليم
hz:Herero|héréro|herero|гереро|الهيريرو
iba:Iban|iban|ибанский|الإيبان
ibb:Ibibio|ibibio|ибибио|الإيبيبيو
ie:Interlingue|interlingue|интерлингве|الإنترلينج
ii:Sichuan Yi|yi du Sichuan|yi de Sichuán|sichuan yi|Yi|носу|السيتشيون يي
ik:Inupiaq|inupiaq|inupiaque|inupiak|Inupiak|инупиак|الإينبياك
ikt:Western Canadian Inuktitut|inuktitut de l’Ouest canadien|inuit del oeste de Canadá|inuktitut canadense ocidental|inuktitut canadese occidentale|Westkanadisches Inuktitut|Westelijk Canadees Inuktitut|восточноканадский инуктитут|الإنكتيتوتية الكندية الغربية
ilo:Iloko|ilocano|Ilokano|илоко|الإيلوكو
inh:Ingush|ingouche|ingush|inguche|Inguschisch|Ingoesjetisch|ингушский|الإنجوشية
io:Ido|ido|идо|الإيدو
iu:Inuktitut|inuktitut|инуктитут|الإينكتيتت
izh:Ingrian|ingrien|ingrico|Ischorisch|Ingrisch
jam:Jamaican Creole English|créole jamaïcain|creolo giamaicano|Jamaikanisch-Kreolisch|Jamaicaans Creools
jbo:Lojban|lojban|ложбан|اللوجبان
jgo:Ngomba|ngomba|nguemba|ngamambo|нгомба|نغومبا
jmc:Machame|matchamé|machame|мачаме|الماتشامية
jpr:Judeo-Persian|judéo-persan|judeo-persa|judaico-persa|giudeo persiano|Jüdisch-Persisch|Judeo-Perzisch|еврейско-персидский|الفارسية اليهودية
jrb:Judeo-Arabic|judéo-arabe|judeo-árabe|judaico-arábico|giudeo arabo|Jüdisch-Arabisch|Judeo-Arabisch|еврейско-арабский|العربية اليهودية
jut:Jutish|jute|jutlandico|Jütisch|Jutlands
kaa:Kara-Kalpak|karakalpak|karakalpako|kara-kalpak|Karakalpakisch|Karakalpaks|каракалпакский|الكارا-كالباك
kab:Kabyle|kabyle|cabileño|cabilo|Kabylisch|кабильский|القبيلية
kac:Kachin|kachin|качинский|الكاتشين
kaj:Jju|jju|каджи|الجو
kam:Kamba|kamba|камба|الكامبا
kaw:Kawi|kawi|кави|الكوي
kbd:Kabardian|kabarde|kabardiano|cabardino|Kabardinisch|Kabardisch|кабардинский|الكاباردايان
kbl:Kanembu|kanembou|kanembu|канембу|كانمبو
kcg:Tyap|tyap|тьяп|التايابية
kde:Makonde|makondé|makonde|maconde|маконде|ماكونده
kea:Kabuverdianu|capverdien|criollo caboverdiano|crioulo cabo-verdiano|capoverdiano|Kaapverdisch Creools|кабувердьяну|كابوفيرديانو
kek:Qʼeqchiʼ
ken:Kenyang|kényang
kfo:Koro|koro|коро|الكورو
kg:Kongo|kikongo|kongo|congolês|Kongolesisch|конго|الكونغو
kgp:Kaingang|caingangue|káingang|kaingang|каинганг|الكاينغانغ
kha:Khasi|khasi|кхаси|الكازية
kho:Khotanese|khotanais|kotanés|khotanês|khotanese|Sakisch|Khotanees|хотанский|الخوتانيز
khq:Koyra Chiini|koyra chiini|койра чиини|كويرا تشيني
khw:Khowar|khowar
ki:Kikuyu|kikuyu|quicuio|Gikuyu|кикуйю|الكيكيو
kiu:Kirmanjki|kirmanjki|Kirmanckî
kj:Kuanyama|kuanyama|cuanhama|Kwanyama|кунама|كوانياما
kkj:Kako|kako|како|لغة الكاكو
kl:Kalaallisut|groenlandais|groenlandés|groenlandês|groenlandese|Grönländisch|Groenlands|гренландский|الكالاليست
kln:Kalenjin|kalendjin|kalenjin|календжин|كالينجين
kmb:Kimbundu|kimboundou|kimbundu|quimbundo|кимбунду|الكيمبندو
koi:Komi-Permyak|komi-permiak|komi permio|komi-permyak|permiaco|Komi-Permjakisch|Komi-Permjaaks|коми-пермяцкий|كومي-بيرماياك
kos:Kosraean|kosraéen|kosraeano|kosraean|Kosraeanisch|Kosraeaans|косраенский|الكوسراين
kpe:Kpelle|kpellé|kpelle|кпелле|الكبيل
kr:Kanuri|kanouri|kanuri|canúri|канури|الكانوري
krc:Karachay-Balkar|karatchaï balkar|karachay-balkar|karachay-Balkar|Karatschaiisch-Balkarisch|Karatsjaj-Balkarisch|карачаево-балкарский|الكاراتشاي-بالكار
kri:Krio|krio
krj:Kinaray-a|kinaray-a
krl:Karelian|carélien|carelio|carélio|careliano|Karelisch|карельский|الكاريلية
kru:Kurukh|kouroukh|kurukh|Oraon|курух|الكوروخ
ks:Kashmiri|cachemiri|cachemir|caxemira|kashmiri|Kaschmiri|Kasjmiri|кашмири|الكشميرية
ksb:Shambala|shambala|шамбала|شامبالا
ksf:Bafia|bafia|бафия|لغة البافيا
ksh:Colognian|kölsch|coloniese|Kölsch|кёльнский|لغة الكولونيان
kum:Kumyk|koumyk|kumyk|Kumükisch|Koemuks|кумыкский|القموقية
kut:Kutenai|kutenai|кутенаи|الكتيناي
kv:Komi|komi|коми|الكومي
kw:Cornish|cornique|córnico|cornico|Kornisch|корнский|الكورنية
kwk:Kwakʼwala|kwak’wala|kwakʼwala|квакиутль|الكواكوالا
kxv:Kuvi|kuvi|куви|الكوفية
lad:Ladino|ladino|giudeo-spagnolo|ладино|اللادينو
lag:Langi|langi|ланго|لانجي
lah:Western Panjabi|lahnda|Lahnda|лахнда|اللاهندا
lam:Lamba|lamba|ламба|اللامبا
lez:Lezghian|lezghien|lezgiano|lezgui|lesgo|Lesgisch|Lezgisch|лезгинский|الليزجية
lfn:Lingua Franca Nova|lingua franca nova
li:Limburgish|limbourgeois|limburgués|limburguês|limburghese|Limburgisch|Limburgs|лимбургский|الليمبورغية
lij:Ligurian|ligure|ligur|Ligurisch|лигурский|الليغورية
lil:Lillooet|lillooet|лиллуэт|الليلويتية
liv:Livonian|livonien|livone|Livisch|Lijfs
lkt:Lakota|lakota|lacota|лакота|لاكوتا
lld:Ladin|ladino|Ladinisch
lmo:Lombard|lombard|lombardo|Lombardisch|ломбардский|اللومبردية
lol:Mongo|mongo|lolo bantu|монго|منغولى
lou:Louisiana Creole|créole louisianais|criollo de Luisiana|crioulo da Louisiana|creolo della Louisiana|Kreol (Louisiana)|Louisiana-Creools|луизианский креольский|الكريولية اللويزيانية
loz:Lozi|lozi|лози|اللوزي
lrc:Northern Luri|lori du Nord|lorí septentrional|luri setentrional|luri settentrionale|Nördliches Luri|Noordelijk Luri|севернолурский|اللرية الشمالية
lsm:Saamia|samia|saamia|саамиа|الساميا
ltg:Latgalian|latgalien|letgallo|Lettgallisch|Letgaals
lu:Luba-Katanga|luba-katanga (kiluba)|luba-katanga|luba-catanga|луба-катанга|اللوبا كاتانغا
lua:Luba-Lulua|luba-kasaï (ciluba)|luba-lulua|луба-лулуа|اللبا-لؤلؤ
lui:Luiseno|luiseño|luiseno|луисеньо|اللوسينو
lun:Lunda|lunda|лунда|اللوندا
luo:Luo|луо|اللو
lus:Mizo|lushaï|mizo|lushai|Lushai|мизо|الميزو
luy:Luyia|luyia|Luhya|лухья|لغة اللويا
lzh:Literary Chinese|chinois littéraire|cinese classico|Klassisches Chinesisch|Klassiek Chinees
lzz:Laz|laze|laz|Lasisch|Lazisch
mad:Madurese|madurais|madurés|madurês|madurese|Maduresisch|Madoerees|мадурский|المادريز
maf:Mafa|mafa|мафа
mag:Magahi|magahi|Khotta|магахи|الماجا
mak:Makasar|makassar|macasar|makasar|Makassarisch|Makassaars|макассарский|الماكاسار
man:Mandingo|mandingue|mandingo|mandinga|Malinke|мандинго|الماندينغ
mas:Masai|maasaï|masái|massai|masai|Massai|Maa|масаи|الماساي
mde:Maba|maba|маба|مابا
mdf:Moksha|mokcha|moksha|mocsa|Mokschanisch|Moksja|мокшанский|الموكشا
mdr:Mandar|mandar|Mandaresisch|мандарский|الماندار
men:Mende|mendé|mende|менде|الميند
mer:Meru|meru|меру|الميرو
mfe:Morisyen|créole mauricien|criollo mauriciano|morisyen|creolo mauriziano|маврикийский креольский|المورسيانية
mga:Middle Irish|moyen irlandais|irlandés medio|irlandês médio|irlandese medio|Mittelirisch|Middeliers|среднеирландский|الأيرلندية الوسطى
mgh:Makhuwa-Meetto|makua|makhuwa-meetto|macua-mêto|макуа-меетто|ماخاوا-ميتو
mgo:Metaʼ|metaʼ|meta’|Meta’|мета|ميتا
mh:Marshallese|marshallais|marshalés|marshalês|marshallese|Marschallesisch|Marshallees|маршалльский|المارشالية
mic:Mi'kmaw|micmac|miquemaque|Micmac|Mi’kmaq|микмак|الميكماكيونية
mid:Mandaic
min:Minangkabau|minangkabau|menangkabau|минангкабау|المينانجكاباو
mnc:Manchu|mandchou|manchú|manchu|Mandschurisch|Mantsjoe|маньчжурский|المانشو
moe:Innu-aimun|innu-aimun|Innu-Aimun|инну-аймун|إينو-ايمون
moh:Mohawk|mohawk|moicano|мохаук|الموهوك
mos:Mossi|moré|mossi|моси|الموسي
mrj:Western Mari|mari occidental|mari occidentale|Bergmari|West-Mari
mua:Mundang|moundang|mundang|мунданг|مندنج
mus:Muscogee|creek|Muskogee|Creek|крик|الكريك
mwl:Mirandese|mirandais|mirandés|mirandês|mirandese|Mirandesisch|Mirandees|мирандский|الميرانديز
mwr:Marwari|marwarî|marwari|марвари|الماروارية
mwv:Mentawai|mentawaï|mentawai
mye:Myene|myènè|myene|миене
myv:Erzya|erzya|Ersja-Mordwinisch|Erzja|эрзянский|الأرزية
mzn:Mazanderani|mazandérani|mazandaraní|mazandarani|Masanderanisch|мазандеранский|المازندرانية
na:Nauru|nauruan|nauruano|nauru|Nauruisch|Nauruaans|науру|النورو
nan:Min Nan Chinese|minnan|chino min nan|min nan|Min Nan|Minnanyu|миньнань|مين-نان الصينية
nap:Neapolitan|napolitain|napolitano|napoletano|Neapolitanisch|Napolitaans|неаполитанский|النابولية
naq:Nama|nama|нама|لغة الناما
nd:North Ndebele|ndébélé du Nord|ndebele septentrional|ndebele do norte|ndebele del nord|Nord-Ndebele|Noord-Ndebele|северный ндебеле|النديبيل الشمالية
nds:Low German|bas-allemand|bajo alemán|baixo alemão|basso tedesco|Niederdeutsch|Nedersaksisch|нижненемецкий|الألمانية السفلى
new:Newari|newari|nevarí|неварский|النوارية
ng:Ndonga|ndonga|dongo|ндонга|الندونجا
nia:Nias|niha|nias|ниас|النياس
niu:Niuean|niuéen|niueano|niue|Niue|Niueaans|ниуэ|النيوي
njo:Ao Naga|ao|Ao-Naga
nmg:Kwasio|ngoumba|kwasio|Ngumba|квасио|كواسيو
nnh:Ngiemboon|ngiemboon|нгиембунд|لغة النجيمبون
nnp:Wancho
nog:Nogai|nogaï|nogai|ногайский|النوجاي
non:Old Norse|vieux norrois|nórdico antiguo|nórdico arcaico|norse antico|Altnordisch|Oudnoors|старонорвежский|النورس القديم
nov:Novial|novial
nqo:N’Ko|n’ko|нко|أنكو
nr:South Ndebele|ndébélé du Sud|ndebele meridional|ndebele do sul|ndebele del sud|Süd-Ndebele|Zuid-Ndbele|южный ндебеле|النديبيل الجنوبي
nus:Nuer|nuer|нуэр|النوير
nv:Navajo|navajo|навахо|النافاجو
nwc:Classical Newari|newarî classique|newari clásico|newari clássico|newari classico|Alt-Newari|Klassiek Nepalbhasa|классический невари|النوارية التقليدية
nym:Nyamwezi|nyamwezi|ньямвези|النيامويزي
nyn:Nyankole|nyankolé|nyankole|ньянколе|النيانكول
nyo:Nyoro|nyoro|ньоро|النيورو
nzi:Nzima|nzema|nzima|нзима|النزيما
oj:Ojibwa|ojibwa|оджибва|الأوجيبوا
ojb:Northwestern Ojibwa|ojibwé du Nord-Ouest|ojibwa noroccidental|ojibwa do noroeste|ojibwe nord-occidentale|Nordwest-Ojibwe|Noordwest-Ojibwe|северо-западный оджибве|أوجيبوا الشمالية الغربية
ojc:Central Ojibwa|ojibwé central|ojibwa central|ojibwe centrale|Zentral-Ojibwe|Centraal Ojibwa|центральный оджибве|أوجيبوا الوسطى
ojs:Oji-Cree|oji-cri|oji-cree|оджи-кри|الأوجي-كري
ojw:Western Ojibwa|ojibwé occidental|ojibwa occidental|ojibwa ocidental|ojibwe occidentale|West-Ojibwe|западный оджибве|الأوجيبوا الغربية
oka:Okanagan|colville-okanagan|okanagan|оканаган|الأوكاناغانية
os:Ossetic|ossète|osético|osseto|ossetico|Ossetisch|осетинский|الأوسيتيك
osa:Osage|osage|оседжи|الأوساج
ota:Ottoman Turkish|turc ottoman|turco otomano|turco ottomano|Osmanisch|Ottomaans-Turks|старотурецкий|التركية العثمانية
pag:Pangasinan|pangasinan|pangasinán|pangasinã|пангасинан|البانجاسينان
pal:Pahlavi|pahlavi|pálavi|Mittelpersisch|пехлевийский|البهلوية
pam:Pampanga|pampangan|pampanga|Pampanggan|пампанга|البامبانجا
pap:Papiamento|papiamento|Papiaments|папьяменто|البابيامينتو
pau:Palauan|palau|palauano|Palau|Palaus|палау|البالوان
pcd:Picard|picard|piccardo|Picardisch
pcm:Nigerian Pidgin|pidgin nigérian|pidgin de Nigeria|pidgin nigeriano|Nigerianisches Pidgin|Nigeriaans Pidgin|нигерийско-креольский|البدجنية النيجيرية
pdc:Pennsylvania German|pennsilfaanisch|tedesco della Pennsylvania|Pennsylvaniadeutsch|Pennsylvania-Duits
pdt:Plautdietsch|bas-prussien
peo:Old Persian|persan ancien|persa antiguo|persa arcaico|persiano antico|Altpersisch|Oudperzisch|староперсидский|الفارسية القديمة
pfl:Palatine German|allemand palatin|tedesco palatino|Pfälzisch|Paltsisch
phn:Phoenician|phénicien|fenicio|fenício|Phönizisch|Foenicisch|финикийский|الفينيقية
pi:Pali|pali|páli|пали|البالية
pis:Pijin|pijin|pidgin salomonense|соломонский пиджин|بيجين
pms:Piedmontese|piémontais|piamontés|piemontês|piemontese|Piemontesisch|Piëmontees|пьемонтский|البيدمونتية
pnt:Pontic|pontique|pontico|Pontisch
pon:Pohnpeian|pohnpei|pohnpeiano|ponape|Ponapeanisch|Pohnpeiaans|понапе|البوهنبيايان
pqm:Maliseet-Passamaquoddy|malécite-passamaquoddy|maliseet-passamaquoddy|malecite–passamaquoddy|malecite-passamaquoddy|малесит-пассамакводди|الماليزيت-باساماكودي
prg:Prussian|prussien|prusiano|prussiano|Altpreußisch|Oudpruisisch|прусский|البروسياوية
pro:Old Provençal|provençal ancien|provenzal antiguo|provençal arcaico|provenzale antico|Altprovenzalisch|Oudprovençaals|старопровансальский|البروفانسية القديمة
quc:Kʼicheʼ|quiché|k’iche’|K’iche’|киче|الكيشية
qug:Chimborazo Highland Quichua|quichua du Haut-Chimborazo|quechua dell’altopiano del Chimborazo|Chimborazo Hochland-Quechua|Kichwa
raj:Rajasthani|rajasthani|rajastani|раджастхани|الراجاسثانية
rap:Rapanui|rapanui|рапануйский|الراباني
rar:Rarotongan|rarotongien|rarotongano|rarotonga|Rarotonganisch|раротонга|الراروتونجاني
rej:Rejang
rgn:Romagnol|romagnol|romagnolo
rhg:Rohingya|rohingya|rohinyá|ruainga|Rohingyalisch|рохинджа|الروهينغية
rif:Riffian|rifain|tarifit|Tarifit|Riffijns
rn:Rundi|roundi|kirundi|rundi|Kirundi|рунди|الرندي
rof:Rombo|rombo|ромбо|الرومبو
rom:Romany|romani|romaní|Romani|цыганский|الغجرية
rtm:Rotuman|rotuman|rotumano|Rotumanisch|Rotumaans
rue:Rusyn|ruthène|ruteno|Russinisch|Roetheens
rug:Roviana|roviana
rup:Aromanian|aroumain|arrumano|aromeno|arumeno|Aromunisch|Aroemeens|арумынский|الأرومانيان
rwk:Rwa|rwa|руанда|الروا
sad:Sandawe|sandawe|сандаве|السانداوي
sah:Yakut|iakoute|sakha|sacha|Jakutisch|Jakoets|саха|الساخيّة
sam:Samaritan Aramaic|araméen samaritain|arameo samaritano|aramaico samaritano|Samaritanisch|Samaritaans-Aramees|самаритянский арамейский|الآرامية السامرية
saq:Samburu|samburu|самбуру|سامبورو
sas:Sasak|sasak|сасакский|الساساك
sat:Santali|santali|сантали|السانتالية
saz:Sourashtra|saurashtra|Saurashtra
sba:Ngambay|ngambay|нгамбайский|نامبي
sbp:Sangu|isangu|sangu|сангу|سانغو
sc:Sardinian|sarde|sardo|Sardisch|Sardijns|сардинский|السردينية
scn:Sicilian|sicilien|siciliano|Sizilianisch|Siciliaans|сицилийский|الصقلية
sco:Scots|écossais|escocés|scots|scozzese|Schottisch|Schots|шотландский|الأسكتلندية
sdc:Sassarese Sardinian|sarde sassarais|sassarese|Sassarisch|Sassarees
sdh:Southern Kurdish|kurde du Sud|kurdo meridional|curdo meridional|curdo meridionale|Südkurdisch|Pahlavani|южнокурдский|الكردية الجنوبية
se:Northern Sami|same du Nord|sami septentrional|sami setentrional|sami del nord|Nordsamisch|Noord-Samisch|северносаамский|سامي الشمالية
see:Seneca|seneca|сенека|السنيكا
seh:Sena|cisena|sena|сена|سينا
sei:Seri|séri|seri
sel:Selkup|selkoupe|selkup|Selkupisch|Selkoeps|селькупский|السيلكب
ses:Koyraboro Senni|koyraboro senni|Koyra Senni|койраборо сенни|كويرابورو سيني
sg:Sango|sango|санго|السانجو
sga:Old Irish|ancien irlandais|irlandés antiguo|irlandês arcaico|irlandese antico|Altirisch|Oudiers|староирландский|الأيرلندية القديمة
sgs:Samogitian|samogitien|samogitico|Samogitisch
shi:Tachelhit|chleuh|tashelhit|tachelhit|Taschelhit|Tashelhiyt|ташельхит|تشلحيت
shn:Shan|shan|Schan|шанский|الشان
shu:Chadian Arabic|arabe tchadien|árabe chadiano|arabo ciadiano|Tschadisch-Arabisch|Tsjadisch Arabisch|чадский арабский|العربية التشادية
sid:Sidamo|sidamo|сидама|السيدامو
sjd:Kildin Sami
sje:Pite Sami
sju:Ume Sami
slh:Southern Lushootseed|lushootseed du Sud|lushootseed meridional|lushootseed do sul|lushootseed meridionale|Süd-Lushootseed|Zuid-Lushootseed|южный лушуцид|لوشوتسيد الجنوبية
sli:Lower Silesian|bas-silésien|tedesco slesiano|Schlesisch (Niederschlesisch)|Silezisch Duits
sly:Selayar|sélayar|selayar
sma:Southern Sami|same du Sud|sami meridional|sami del sud|Südsamisch|Zuid-Samisch|южносаамский|السامي الجنوبي
smj:Lule Sami|same de Lule|sami lule|sami de Lule|sami di Lule|Lule-Samisch|луле-саамский|السامي لولي
smn:Inari Sami|same d’Inari|sami inari|lapão de Inari|sami di Inari|Inari-Samisch|инари-саамский|الإيناري سامي
sms:Skolt Sami|same skolt|sami skolt|sami de Skolt|Skolt-Samisch|колтта-саамский|السكولت سامي
snk:Soninke|soninké|soninquê|soninke|сонинке|السونينك
sog:Sogdien|sogdien|sogdiano|Sogdisch|согдийский|السوجدين
srn:Sranan Tongo|sranan tongo|surinamês|Srananisch|Sranantongo|сранан-тонго|السرانان تونجو
srr:Serer|sérère|serer|serere|серер|السرر
ss:Swati|swati|suazi|suázi|Swazi|свази|السواتي
ssy:Saho|saho|сахо|لغة الساهو
stq:Saterland Frisian|saterlandais|saterfriesisch|Saterfriesisch|Saterfries
str:Straits Salish|salish des détroits|salish de los estrechos|salish do estreito norte|salish straits|стрейтс салиш|سترايتس ساليش
suk:Sukuma|soukouma|sukuma|сукума|السوكوما
sus:Susu|soussou|susu|Soesoe|сусу|السوسو
sux:Sumerian|sumérien|sumerio|sumério|sumero|Sumerisch|Soemerisch|шумерский|السومارية
swb:Comorian|comorien|comorense|comoriano|Komorisch|Shimaore|коморский|القمرية
syc:Classical Syriac|syriaque classique|siríaco clásico|siríaco clássico|siriaco classico|Altsyrisch|Klassiek Syrisch|классический сирийский|سريانية تقليدية
syr:Syriac|syriaque|siriaco|siríaco|Syrisch|сирийский|السريانية
szl:Silesian|silésien|silesio|silesiano|slesiano|Schlesisch (Wasserpolnisch)|Silezisch|силезский|السيليزية
tce:Southern Tutchone|tutchone du Sud|tutchone meridional|tutchone do sul|tutchone meridionale|Südliches Tutchone|Zuid-Tutchone|южный тутчоне|التوتشون الجنوبية
tcy:Tulu|toulou|tulu
tem:Timne|timné|temne|timne|Temne|темне|التيمن
teo:Teso|teso|тесо|تيسو
ter:Tereno|tereno|терено|التيرينو
tet:Tetum|tétoum|tetún|tétum|tetum|Tetun|тетум|التيتم
tgx:Tagish|tagish|тагиш|التاغيش
tht:Tahltan|tahltan|талтан|التالتان
tig:Tigre|tigré|tigre|тигре|التيغرية
tiv:Tiv|tiv|тиви|التيف
tkl:Tokelauan|tokelau|tokelauano|toquelauano|Tokelauanisch|Tokelaus|токелайский|التوكيلاو
tkr:Tsakhur|tsakhour|tsakhur|Tsachurisch
tlh:Klingon|klingon|Klingonisch|клингонский|الكلينجون
tli:Tlingit|tlingit|tlinguite|тлингит|التلينغيتية
tly:Talysh|talysh|taliscio|Talisch
tmh:Tamashek|tamacheq|tamashek|tamaxeque|Tamaseq|тамашек|التاماشيك
tog:Nyasa Tonga|tonga nyasa|tonga del Nyasa|tonganês de Nyasa|nyasa del Tonga|тонга|تونجا - نياسا
tok:Toki Pona|toki pona|токипона|التوكي-بونا
tpi:Tok Pisin|tok pisin|Neumelanesisch|ток-писин|التوك بيسين
tru:Turoyo|touroyo|turoyo|туройо
trv:Taroko|taroko|седекский|لغة التاروكو
trw:Torwali
tsd:Tsakonian|tsakonien|zaconico|Tsakonisch
tsi:Tsimshian|tsimshian|tsimshiano|цимшиан|التسيمشيان
ttm:Northern Tutchone|tutchone du Nord|tutchone septentrional|tutchone setentrional|tutchone settentrionale|Nördliches Tutchone|Noord-Tutchone|северный тутчоне|التوتشون الشمالية
ttt:Muslim Tat|tati caucasien|tat islamico|Tatisch|Moslim Tat
tum:Tumbuka|tumbuka|Toemboeka|тумбука|التامبوكا
tvl:Tuvalu|tuvalu|tuvaluano|Tuvaluisch|Tuvaluaans|тувалу|التوفالو
twq:Tasawaq|tasawaq|тасавак|تاساواق
ty:Tahitian|tahitien|tahitiano|taitiano|Tahitisch|Tahitiaans|таитянский|التاهيتية
tyv:Tuvinian|touvain|tuviniano|tuvinian|Tuwinisch|Toevaans|тувинский|التوفية
tzm:Central Atlas Tamazight|amazighe de l’Atlas central|tamazight del Atlas Central|tamazight do Atlas Central|tamazight|Zentralatlas-Tamazight|Tamazight (Centraal-Marokko)|среднеатласский тамазигхтский|الأمازيغية وسط الأطلس
udm:Udmurt|oudmourte|udmurt|udmurte|Udmurtisch|Oedmoerts|удмуртский|الأدمرت
uga:Ugaritic|ougaritique|ugarítico|ugaritico|Ugaritisch|Oegaritisch|угаритский|اليجاريتيك
umb:Umbundu|umbundu|mbundu|умбунду|الأمبندو
vai:Vai|vaï|ваи|الفاي
ve:Venda|venda|венда|الفيندا
vec:Venetian|vénitien|veneciano|vêneto|veneto|Venetisch|Venetiaans|венецианский|البندقية
vep:Veps|vepse|vepso|Wepsisch
vls:West Flemish|flamand occidental|fiammingo occidentale|Westflämisch|West-Vlaams
vmf:Main-Franconian|franconien du Main|Mainfränkisch|Opperfrankisch
vmw:Makhuwa|macua|makua|Makua|макуа|الماكوا
vo:Volapük|volapük|volapuque|волапюк|لغة الفولابوك
vot:Votic|vote|vótico|voto|Wotisch|Votisch|водский|الفوتيك
vro:Võro|võro
vun:Vunjo|vunjo|вунджо|الفونجو
wae:Walser|walser|Walliserdeutsch|валлисский|الوالسر
wal:Wolaytta|walamo|wolayta|wolaytta|Walamo|воламо|الولاياتا
war:Waray|waray|варай|الواراي
was:Washo|washo|вашо|الواشو
wbp:Warlpiri|warlpiri|вальбири|وارلبيري
wo:Wolof|wolof|wólof|uolofe|волоф|الولوفية
wuu:Wu Chinese|wu|chino wu|Wu|Wuyu|у|الوو الصينية
xal:Kalmyk|kalmouk|kalmyk|Kalmückisch|Kalmuks|калмыцкий|الكالميك
xmf:Mingrelian|mingrélien|mengrelio|Mingrelisch|Mingreels
xnr:Kangri|kangri|kandri|кангри|كانغري
xog:Soga|soga|lusoga|сога|السوغا
yao:Yao|yao|yao (bantu)|яо|الياو
yap:Yapese|yapois|yapés|yapese|Yapesisch|Yapees|яп|اليابيز
yav:Yangben|yangben|янгбен|يانجبن
ybb:Yemba|yemba|йемба|يمبا
yrl:Nheengatu|nheengatou|ñe’engatú|nheengatu|ньенгату|النيينجاتو
yue:Cantonese|cantonais|cantonés|cantonês|cantonese|Kantonesisch|Kantonees|кантонский|الكَنْتُونية
za:Zhuang|zhuang|чжуань|الزهيونج
zap:Zapotec|zapotèque|zapoteco|zapotec|Zapotekisch|сапотекский|الزابوتيك
zbl:Blissymbols|symboles Bliss|símbolos Bliss|símbolos blis|blissymbol|Bliss-Symbole|Blissymbolen|блиссимволика|رموز المعايير الأساسية
zea:Zeelandic|zélandais|zelandese|Seeländisch|Zeeuws
zen:Zenaga|zenaga|зенагский|الزيناجا
zgh:Standard Moroccan Tamazight|amazighe standard marocain|tamazight estándar marroquí|tamazirte marroqino padrão|tamazight del Marocco standard|Tamazight|Standaard Marokkaanse Tamazight|тамазигхтский|التمازيغية المغربية القياسية
zun:Zuni|zuñi|zunhi|zuni|зуньи|الزونية
zza:Zaza|zazaki|zaza|заза|زازا
`;

export const MORE_NAMES: ReadonlyMap<string, readonly string[]> = new Map(
  DATA.trim()
    .split("\n")
    .map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1).split("|")]),
);
