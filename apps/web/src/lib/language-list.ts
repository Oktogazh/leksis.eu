// The languages offered by name when one is added to a corpus: every language the Unicode CLDR has a
// name for (version 49.0), with its name in itself when known. Browsers cannot list the languages they
// know, and few of them know a small language's own name. Any other language is added by its code.
// Made from Node's Intl.DisplayNames over all the codes of two and three letters. Unicode License v3
// (public/unicode-license.txt). Their names in the interface's language: language-names-*.ts.
const DATA = `
aa,ab,ace,ach,ada,ady,ae,aeb,af:Afrikaans,afh,agq:Aghem,ain,ak:Akan,akk,akz,ale,aln,alt,am:አማርኛ,an,ang,ann,anp,apw,ar:العربية,arc,arn,aro,arp,arq,
ars:اللهجة النجدية,arw,ary,arz,as:অসমীয়া,asa:Kipare,ase,ast:asturianu,atj,av,avk,awa,ay,az:azərbaycan,ba:башҡорт,bal,ban,bar,bas:Ɓàsàa,bax,bbc,bbj,
be:беларуская,bej,bem:Ichibemba,bew,bez:Hibena,bfd,bfq,bg:български,bgc:हरियाणवी,bgn,bh,bho:भोजपुरी,bi,bik,bin,bjn,bkm,bla,blo:anii kagɩja,blt,
bm:bamanakan,bn:বাংলা,bo:བོད་སྐད་,bpy,bqi,br:brezhoneg,bra,brh,brx:बर’,bs:bosanski,bss,bua:буряад,bug,bum,byn,byv,ca:català,cad,car,cay,cch,
ccp:𑄌𑄋𑄴𑄟𑄳𑄦,ce:нохчийн,ceb:Cebuano,cgg:Rukiga,ch,chb,chg,chk,chm,chn,cho,chp,chr:ᏣᎳᎩ,chy,cic,ckb:کوردیی ناوەندی,clc,co,cop,cps,cr,crg,crh,crj,crk,
crl,crm,crr,crs,cs:čeština,csb,csw:ᓀᐦᐃᓇᐍᐏᐣ,cu,cv:чӑваш чӗлхи,cy:Cymraeg,da:dansk,dak,dar,dav:Kitaita,de:Deutsch,del,den,dgr,din,dje:Zarmaciine,
doi:डोगरी,dsb:dolnoserbšćina,dtp,dua:duálá,dum,dv,dyo:joola,dyu,dz:རྫོང་ཁ,dzg,ebu:Kĩembu,ee:eʋegbe,efi,egl,egy,eka,el:Ελληνικά,elx,en:English,enm,
eo:Esperanto,es:español,esu,et:eesti,eu:euskara,ewo:ewondo,ext,fa:فارسی,fan,fat,ff:Pulaar,fi:suomi,fil:Filipino,fit,fj,fo:føroyskt,fon,fr:français,frc,
frm,fro,frp,frr,frs,fur:furlan,fy:Frysk,ga:Gaeilge,gaa:Gã,gag,gan,gay,gba,gbz,gd:Gàidhlig,gez,gil,gl:galego,glk,gmh,gn,goh,gon,gor,got,grb,grc,
gsw:Schwiizertüütsch,gu:ગુજરાતી,guc,gur,guz:Ekegusii,gv:Gaelg,gwi,ha:Hausa,hai,hak,haw:ʻŌlelo Hawaiʻi,hax,he:עברית,hi:हिन्दी,hif,hil,hit,hmn,hnj,ho,
hr:hrvatski,hsb:hornjoserbšćina,hsn,ht,hu:magyar,hup,hur,hy:հայերեն,hz,ia:interlingua,iba,ibb,id:Indonesia,ie:Interlingue,ig:Asụsụ Igbo,ii:ꆈꌠꉙ,ik,ikt,
ilo,inh,io,is:íslenska,it:italiano,iu,izh,ja:日本語,jam,jbo,jgo:Ndaꞌa,jmc:Kimachame,jpr,jrb,jut,jv:Jawa,ka:ქართული,kaa,kab:Taqbaylit,kac,kaj,kam:Kikamba,
kaw,kbd,kbl,kcg,kde:Chimakonde,kea:kabuverdianu,kek,ken,kfo,kg,kgp:kanhgág,kha,kho,khq:Koyra ciini,khw,ki:Gĩgĩkũyũ,kiu,kj,kk:қазақ тілі,kkj:kakɔ,
kl:kalaallisut,kln:Kalenjin,km:ខ្មែរ,kmb,kn:ಕನ್ನಡ,ko:한국어,koi,kok:कोंकणी,kos,kpe,kr,krc,kri,krj,krl,kru,ks:کٲشُر,ksb:Kishambaa,ksf:rikpa,ksh:Kölsch,
ku:kurdî (kurmancî),kum,kut,kv,kw:kernewek,kwk,kxv:kuvi,ky:кыргызча,la,lad,lag:Kɨlaangi,lah,lam,lb:Lëtzebuergesch,lez,lfn,lg:Luganda,li,lij:ligure,lil,
liv,lkt:Lakȟólʼiyapi,lld,lmo:Lombard,ln:lingála,lo:ລາວ,lol,lou,loz,lrc:لۊری شومالی,lsm,lt:lietuvių,ltg,lu:Tshiluba,lua,lui,lun,luo:Dholuo,lus,
luy:Luluhia,lv:latviešu,lzh,lzz,mad,maf,mag,mai:मैथिली,mak,man,mas:Maa,mde,mdf,mdr,men,mer:Kĩmĩrũ,mfe:kreol morisien,mg:Malagasy,mga,mgh:Makua,
mgo:metaʼ,mh,mi:Māori,mic,mid,min,mk:македонски,ml:മലയാളം,mn:монгол,mnc,mni:মৈতৈলোন্,moe,moh,mos,mr:मराठी,mrj,ms:Melayu,mt:Malti,mua:MUNDAŊ,mus,mwl,
mwr,mwv,my:မြန်မာ,mye,myv,mzn:مازرونی,na,nan,nap,naq:Khoekhoegowab,nb:norsk bokmål,nd:isiNdebele,nds:Neddersass’sch,ne:नेपाली,new,ng,nia,niu,njo,
nl:Nederlands,nmg,nn:norsk nynorsk,nnh:Shwóŋò ngiembɔɔn,nnp,no:norsk,nog,non,nov,nqo:ߒߞߏ,nr,nso:Sesotho sa Leboa,nus:Thok Nath,nv,nwc,ny,nym,
nyn:Runyankore,nyo,nzi,oc:occitan,oj,ojb,ojc,ojs,ojw,oka,om:Oromoo,or:ଓଡ଼ିଆ,os:ирон,osa,ota,pa:ਪੰਜਾਬੀ,pag,pal,pam,pap,pau,pcd,pcm:Naijíriá Píjin,pdc,
pdt,peo,pfl,phn,pi,pis,pl:polski,pms:piemontèis,pnt,pon,pqm,prg:prūsiskan,pro,ps:پښتو,pt:português,qu:Runasimi,quc,qug,raj:राजस्थानी,rap,rar,rej,rgn,
rhg,rif,rm:rumantsch,rn:Ikirundi,ro:română,rof:Kihorombo,rom,rtm,ru:русский,rue,rug,rup,rw:Ikinyarwanda,rwk:Kiruwa,sa:संस्कृत भाषा,sad,sah:саха тыла,
sam,saq:Kisampur,sas,sat:ᱥᱟᱱᱛᱟᱲᱤ,saz,sba,sbp:Ishisangu,sc:sardu,scn:sicilianu,sco,sd:سنڌي,sdc,sdh,se:davvisámegiella,see,seh:sena,sei,sel,
ses:Koyraboro senni,sg:Sängö,sga,sgs,shi:ⵜⴰⵛⵍⵃⵉⵜ,shn:တႆး,shu,si:සිංහල,sid,sjd,sje,sju,sk:slovenčina,sl:slovenščina,slh,sli,sly,sm,sma,smj,
smn:anarâškielâ,sms,sn:chiShona,snk,so:Soomaali,sog,sq:shqip,sr:српски,srn,srr,ss,ssy,st:Sesotho,stq,str,su:Basa Sunda,suk,sus,sux,sv:svenska,
sw:Kiswahili,swb,syc,syr:ܣܘܪܝܝܐ,szl:ślōnski,ta:தமிழ்,tce,tcy,te:తెలుగు,tem,teo:Kiteso,ter,tet,tg:тоҷикӣ,tgx,th:ไทย,tht,ti:ትግርኛ,tig,tiv,tk:türkmen dili,
tkl,tkr,tlh,tli,tly,tmh,tn:Setswana,to:lea fakatonga,tog,tok:toki pona,tpi,tr:Türkçe,tru,trv,trw,ts,tsd,tsi,tt:татар,ttm,ttt,tum,tvl,tw,
twq:Tasawaq senni,ty,tyv:Тыва,tzm:Tamaziɣt n laṭlaṣ,udm,ug:ئۇيغۇرچە,uga,uk:українська,umb,ur:اردو,uz:o‘zbek,vai:ꕙꔤ,ve,vec:veneto,vep,vi:Tiếng Việt,vls,
vmf,vmw:emakhuwa,vo,vot,vro,vun:Kyivunjo,wa,wae:Walser,wal,war,was,wbp,wo:Wolof,wuu,xal,xh:IsiXhosa,xmf,xnr:कांगड़ी,xog:Olusoga,yao,yap,yav:nuasue,ybb,
yi:ייִדיש,yo:Èdè Yorùbá,yrl:nheẽgatu,yue:粵語,za:Vahcuengh,zap,zbl,zea,zen,zgh:ⵜⴰⵎⴰⵣⵉⵖⵜ,zh:中文,zu:isiZulu,zun,zza`;

/** Tag → its name in itself, or "". */
export const KNOWN_LANGUAGES: ReadonlyMap<string, string> = new Map(
  DATA.split(",").map((e) => [e.split(":")[0]!.trim(), e.split(":")[1] ?? ""] as const),
);

/** Names in themselves of the other tags our corpora use, from CLDR as well. Not offered as languages to add. */
export const VARIANT_NAMES: ReadonlyMap<string, string> = new Map([
  ["ar-latn", "العربية (اللاتينية)"],
  ["fa-af", "دری"],
  ["ks-deva", "कॉशुर (देवनागरी)"],
  ["tl", "Filipino"],
  ["zh-hans", "简体中文"],
  ["zh-hant", "繁體中文"],
]);
