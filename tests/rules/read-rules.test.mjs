// Проверка правил чтения database.rules.json в эмуляторе Firebase (без обращения к настоящей базе).
// Запуск (нужны Node и Java):
//   npm i --no-save firebase-tools @firebase/rules-unit-testing firebase
//   npx firebase emulators:exec --only database --project demo-test "node tests/rules/read-rules.test.mjs"
// с firebase.json вида {"database":{"rules":"database.rules.json"},"emulators":{"database":{"port":9000}}}.
// Что проверяется: открытые разделы читаются, accessTokens/emailLogins/usernames/devicePairings — только по точному
// ключу, owners/googleLinks/resetConfirmations/assistantRequests и корень — никак; запись и старые .validate — как были.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import fs from 'fs';
const env = await initializeTestEnvironment({ projectId:'demo-test', database:{ host:'127.0.0.1', port:9000, rules: fs.readFileSync(process.env.RULES_FILE || 'database.rules.json','utf8') } });
await env.withSecurityRulesDisabled(async (c)=>{ await c.database().ref('/').set({
  users:{'100':{playerId:'PLR-1',role:'user',points:1000,firstName:'A'}, 'guest_x':{playerId:'PLR-2',role:'user'}},
  accessTokens:{tok1:{label:'t'}}, emailLogins:{e1:'100'}, vaultEmail:{meta:{done:true,phase:'users'},idx:{h1:'gv1.d1.AAAA.BBBB'},users:{'100':'gv1.d1.CCCC.DDDD'}}, usernames:{bob:'100'}, devicePairings:{ABC234:{status:'pending'}},
  owners:{'100':'uidX'}, googleLinks:{x:'y'}, resetConfirmations:{r:{code:1}}, assistantRequests:{a:{messages:1}},
  config:{maintenanceMode:false, closedBeta:false}, errorReports:{e:{m:1}}, logs:{l1:{a:1}}, presence:{'100':true},
  videochat:{communities:{'-1':{joinCode:'ZZZ111'}}}, clans:{c1:{name:'x'}}, battles:{b1:{hostId:'100'}}, matches:{m1:{finishedAt:1}}, queue:{}, leaderboardNew:{a:1},
  launcherFeedback:{f1:{type:'bug',text:'x',status:'new',createdAt:1,shots:1}}, launcherFeedbackShots:{f1:{0:'data:image/jpeg;base64,AAAA'}}, launcherFeedbackNew:{f1:true},
  chatAdmin:{'-1001234567890':{meta:{enabled:true,title:'Чат'},daily:{'2026-11-11':{joins:1}}}, _owners:{'700':{'-1001234567890':{title:'Чат'}}}},
  appGrants:{'200':{chats:true}},
  videochatKeeper:{enabled:true,chats:{'-1001234567890':{at:1}}},
  recorders:{'aaaabbbbccccdddd':{h:'0'.repeat(64),name:'Ноутбук',at:1}}, recorderReports:{'aaaabbbbccccdddd':{at:1,state:'ok',lines:['строка журнала']}},
  mailer:{bots:{'111111111':{username:'helper_bot',enc:'v1.AAAA.BBBB'}}, campaigns:{cabc123456:{name:'Анонсы',status:'paused',chats:{'-1001234567890':{title:'Чат'}},senders:{main:true},variants:{v0:{text:'Привет'}}}}, chatLast:{'-1001234567890':1}, log:{'2026-11-11':{x:{at:1,ok:true}}}},
  gatewayAccounts:{aaaaaaaaaaaaaaaaaaaaaaaa:{name:'Alex',createdAt:1,lastSeen:2,termsV:1}}, gatewayBlocks:{bbbbbbbbbbbbbbbbbbbbbbbb:{at:1,reason:'x',by:'1'}}, gatewayBlockedDevices:{cccccccccccccccccccccccccccccccc:{at:1,reason:'x',by:'1'}}
}); });
const anon = env.unauthenticatedContext().database();
let fail=0;
async function r(path, expect){ let ok; try{ await anon.ref(path).get(); ok=true;}catch(e){ ok=false; } const good = ok===expect; if(!good) fail++; console.log(good?'PASS':'FAIL', 'read', path, ok?'allowed':'denied'); }
async function q(path, child, val, expect){ let ok; try{ await anon.ref(path).orderByChild(child).equalTo(val).get(); ok=true;}catch(e){ok=false;} const good=ok===expect; if(!good)fail++; console.log(good?'PASS':'FAIL','query',path,child, ok?'allowed':'denied'); }
async function w(path, val, expect){ let ok; try{ await anon.ref(path).set(val); ok=true;}catch(e){ok=false;} const good=ok===expect; if(!good)fail++; console.log(good?'PASS':'FAIL','write',path, ok?'allowed':'denied'); }
// открытые чтения
for (const p of ['users','users/100','logs','presence','config','config/maintenanceMode','errorReports','videochat','videochat/communities','clans','battles','matches','queue','leaderboardNew','deviceTrustRequests']) await r(p,true);
await q('users','playerId','PLR-1',true); await q('users','role','user',true); await q('videochat/communities','joinCode','ZZZ111',true);
// точечное чтение
for (const p of ['accessTokens/tok1','usernames/bob','devicePairings/ABC234']) await r(p,true);
// почты (emailLogins) и сейф (vaultEmail) закрыты целиком, даже по точному ключу: читает и пишет только Worker токеном сервисного аккаунта
for (const p of ['emailLogins/e1','vaultEmail','vaultEmail/meta','vaultEmail/idx/h1','vaultEmail/users/100']) await r(p,false);
// списком — закрыто
for (const p of ['accessTokens','emailLogins','vaultEmail','usernames','devicePairings','owners','owners/100','googleLinks','resetConfirmations','assistantRequests','/']) await r(p,false);
// запись, как раньше
await w('users/100/lastSeen',123,true); await w('usernames/zed','100',true);
await w('accessTokens/tok2',{label:'x',createdAt:1,createdBy:'1',permissions:{a:true}},true); await w('devicePairings/ZZZ999',{status:'pending'},true);
await w('logs/l2',{a:2},true); await w('config/maintenanceMode',true,true); await w('newthing/x',1,true);
await w('users/100/role','admin',false);   // старое правило сохранилось
await w('emailLogins/e2','100',false);                         // нельзя записать почту напрямую — только через Worker
await w('emailLogins/e1','200',false);                         // нельзя подменить чужую привязку
await w('vaultEmail/idx/h2','gv1.d1.X.Y',false);               // нельзя подсунуть запись в сейф
await w('vaultEmail/meta/done',false,false);                   // нельзя сбросить признак переноса
await w('users/100/trustedDevices/k',{a:1},false);
// транзакция на usernames (как в панели) — нужно чтение по ключу
let tx; try{ const res=await anon.ref('usernames/newname').transaction(c=>c===null?'100':undefined); tx=res.committed; }catch(e){ tx='ERR '+e.message; } console.log(tx===true?'PASS':'FAIL','transaction usernames/newname',tx); if(tx!==true)fail++;
// сообщения из лаунчера: список закрыт, по точному ключу читается (статус и ответ), запись — только с допустимыми полями
for (const p of ['launcherFeedback','launcherFeedbackShots','launcherFeedbackNew']) await r(p,false);
for (const p of ['launcherFeedback/f1','launcherFeedback/f1/status','launcherFeedbackShots/f1']) await r(p,true);
await w('launcherFeedback/f2',{type:'idea',text:'Добавьте тёмную тему',status:'new',createdAt:1,shots:0,system:'Windows 11',account:{id:'100',name:'A',playerId:'PLR-1'}},true);
await w('launcherFeedback/f1/status','done',true); await w('launcherFeedback/f1/reply','Исправлено',true); await w('launcherFeedback/f1/replyAt',5,true);
await w('launcherFeedback/f3/type','spam',false);                 // неизвестный тип
await w('launcherFeedback/f3/text','x'.repeat(4001),false);       // слишком длинный текст
await w('launcherFeedback/f3/status','hacked',false);             // неизвестный статус
await w('launcherFeedback/f3/shots',9,false);                     // скриншотов не больше трёх
await w('launcherFeedback/f3/evil','1',false);                    // посторонние поля не принимаются
await w('launcherFeedback/f3/account/token','1',false);
await w('launcherFeedbackShots/f2/0','data:image/jpeg;base64,/9j/4AAQ',true);
await w('launcherFeedbackShots/f2/1','data:text/html;base64,PHNjcmlwdD4=',false);   // только JPEG
await w('launcherFeedbackShots/f2/2','data:image/jpeg;base64,'+'A'.repeat(400000),false);  // слишком большой
await w('launcherFeedbackNew/f2',true,true); await w('launcherFeedbackNew/f3','yes',false);
await w('launcherFeedback/f2',null,true);                          // удаление владельцем

// Gateway Plus: аккаунты шлюза. Списком закрыто, по точному ключу читается; блокировки клиент записать не может (пишет только Worker).
for (const p of ['gatewayAccounts','gatewayBlocks','gatewayBlockedDevices']) await r(p,false);
for (const p of ['gatewayAccounts/aaaaaaaaaaaaaaaaaaaaaaaa','gatewayBlocks/bbbbbbbbbbbbbbbbbbbbbbbb','gatewayBlockedDevices/cccccccccccccccccccccccccccccccc','gatewayBlocks/zzzzzzzzzzzzzzzzzzzzzzzz']) await r(p,true);
const ID='dddddddddddddddddddddddd';
await w('gatewayAccounts/'+ID,{name:'Новый',createdAt:5,lastSeen:5,termsV:1,ver:'2.0.0',dev:'0123456789abcdef0123456789abcdef',servers:1},true);
await w('gatewayAccounts/'+ID+'/lastSeen',9,true); await w('gatewayAccounts/'+ID+'/servers',2,true);
await w('gatewayAccounts/'+ID+'/createdAt',99,false);              // дата создания не меняется
await w('gatewayAccounts/'+ID+'/name','x'.repeat(31),false);       // слишком длинное имя
await w('gatewayAccounts/'+ID+'/evil','1',false);                  // посторонние поля не принимаются
await w('gatewayAccounts/'+ID+'/dev','not-hex',false);
await w('gatewayAccounts/'+ID+'/servers',99,false);
await w('gatewayAccounts/badid',{name:'A',createdAt:1},false);     // ключ — 24 знака 0-9a-f
await w('gatewayAccounts/eeeeeeeeeeeeeeeeeeeeeeee',{lastSeen:1},false);   // без имени и даты создания
await w('gatewayBlocks/'+ID,{at:1,reason:'self',by:'me'},false);   // блокировку клиент поставить/подделать не может
await w('gatewayBlocks/bbbbbbbbbbbbbbbbbbbbbbbb/reason','edited',false);
await w('gatewayBlockedDevices/cccccccccccccccccccccccccccccccc/reason','edited',false);
await w('gatewayBlockedDevices/ffffffffffffffffffffffffffffffff',{at:1},false);
// ИЗВЕСТНОЕ ОГРАНИЧЕНИЕ: корень базы открыт на запись (.write: true), а .validate на удаление не действует — человек, знающий свой номер, может стереть свою блокировку.
// Тест фиксирует это, чтобы документация не обещала лишнего (см. CLAUDE.md: «Gateway Plus»). Настоящая защита — отдельная база со строгими правилами.
await w('gatewayBlocks/bbbbbbbbbbbbbbbbbbbbbbbb',null,true);
// Админ-бот чатов (chatAdmin/<id чата>): имена и входы участников. Не читается никак (даже по точному ключу — читает только панель через Worker
// /admin-read), клиент ничего не записывает и не меняет: пишет только Worker токеном сервисного аккаунта (правила для него не действуют).
for (const p of ['chatAdmin','chatAdmin/-1001234567890','chatAdmin/-1001234567890/meta','chatAdmin/-1001234567890/daily']) await r(p,false);
await w('chatAdmin/-1001234567890/meta/enabled',false,false);       // нельзя выключить/подделать
await w('chatAdmin/-1009999999999',{meta:{enabled:true}},false);    // нельзя завести чат
// Бан по устройству: метки устройств человека не читаются (иначе их можно было бы подсмотреть и подсунуть чужую); клиент пишет только свою метку (24 hex → время);
// список забаненных устройств читается только по точному ключу, а записывает его один Worker.
await r('deviceTags',false); await r('deviceTags/700',false); await r('bannedDevices',false);
await w('deviceTags/700/aaaaaaaaaaaaaaaaaaaaaaaa',1,true); await w('deviceTags/700/zz',1,false); await w('deviceTags/700/bbbbbbbbbbbbbbbbbbbbbbbb','x',false);
await w('bannedDevices/cccccccccccccccccccccccc',{at:1},false);
await w('chatAdmin/-1001234567890/daily/2026-11-11/joins',999,false); // нельзя накрутить статистику
// ИЗВЕСТНОЕ ОГРАНИЧЕНИЕ (как у gatewayBlocks): стереть можно, если знаешь точный номер чата — .validate на удаление не действует. Копия базы раз в сутки.
await w('chatAdmin/-1001234567890',null,true);
// Права админов по приложениям (appGrants/<uid>) и владельцы чатов (chatAdmin/_owners): не читаются и не пишутся клиентом —
// иначе любой выдал бы себе «Чаты», «VPN» или чужой чат. Пишет только Worker (токен сервисного аккаунта).
for (const p of ['appGrants','appGrants/200','appGrants/200/chats','chatAdmin/_owners','chatAdmin/_owners/700']) await r(p,false);
await w('appGrants/300/chats',true,false);
await w('appGrants/200',{chats:true,gateway:true},false);
await w('chatAdmin/_owners/300/-1009999999999',{title:'чужой'},false); // нельзя назначить себя владельцем чата
// Хранитель видеочата: список групп читается (его читает задача GitHub без ключа), но менять его может только Worker
await r('videochatKeeper/chats',true);
await w('videochatKeeper/chats/-1009999999999',{at:1},false);
await w('videochatKeeper/enabled',false,false);
// Рассылки (mailer): зашифрованные токены ботов и расписание. Не читается никак; клиент не может ни завести рассылку, ни изменить чужую, ни подсунуть
// бота: рассылки исполняет Worker, и всё, что он исполняет, должно быть написано им самим (токеном сервисного аккаунта; правила для него не действуют).
for (const p of ['mailer','mailer/bots','mailer/bots/111111111','mailer/bots/111111111/enc','mailer/campaigns','mailer/campaigns/cabc123456','mailer/log','mailer/chatLast']) await r(p,false);
await w('mailer/campaigns/cnew1234567',{name:'Спам',status:'active',chats:{'-1009999999999':{title:'x'}},senders:{main:true},variants:{v0:{text:'реклама'}}},false); // нельзя завести рассылку
await w('mailer/campaigns/cabc123456/status','active',false);                                   // нельзя запустить чужую
await w('mailer/campaigns/cabc123456/chats/-1009999999999',{title:'x'},false);                  // нельзя добавить чат в чужую рассылку
await w('mailer/campaigns/cabc123456/variants/v0/text','подмена',false);                        // нельзя подменить текст
await w('mailer/campaigns/cabc123456/senders/222222222',true,false);                            // нельзя добавить отправителя
await w('mailer/bots/222222222',{username:'evil_bot',enc:'v1.x.y'},false);                      // нельзя подсунуть бота
await w('mailer/bots/111111111/enc','v1.x.y',false);                                            // нельзя подменить токен
await w('mailer/pairs/main_-1001234567890',{fails:0},false);                                    // нельзя править здоровье пар
await w('mailer/chatLast/-1001234567890',0,false);                                              // нельзя сбросить паузу между отправками
await w('mailer/log/2026-11-11/y',{at:1,ok:true},false);                                        // нельзя писать в журнал
// Ghost Shell Recorder в Терминале: хеш ключа связи и последние строки журнала. Не читается никак (в журнале бывают названия чатов), клиент ничего
// не пишет: отчёты принимает Worker, проверив ключ, и пишет их токеном сервисного аккаунта.
for (const p of ['recorders','recorders/aaaabbbbccccdddd','recorders/aaaabbbbccccdddd/h','recorderReports','recorderReports/aaaabbbbccccdddd','recorderReports/aaaabbbbccccdddd/lines']) await r(p,false);
await w('recorders/eeeeffff00001111',{h:'1'.repeat(64),name:'Чужой',at:1},false);                    // нельзя подсунуть свой ключ связи
await w('recorders/aaaabbbbccccdddd/h','2'.repeat(64),false);                                    // нельзя подменить хеш чужого ключа
await w('recorderReports/aaaabbbbccccdddd',{at:2,state:'подделка',lines:['x']},false);            // нельзя подделать отчёт
await w('recorderReports/aaaabbbbccccdddd/lines/0','x',false);
// ИЗВЕСТНОЕ ОГРАНИЧЕНИЕ (как у chatAdmin и gatewayBlocks): .validate на удаление не действует — стереть можно, если знаешь точный путь (номер рассылки случайный).
await w('mailer/campaigns/cabc123456',null,true);
// то же ограничение у emailLogins и vaultEmail: .validate на удаление не действует (стереть можно, зная точный путь); копия базы раз в сутки
await w('emailLogins/e1',null,true);
console.log(fail?('FAILED '+fail):'ALL PASS');
await env.cleanup();
