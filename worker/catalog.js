const BASE_EMOTIONS=[
{id:"0001",name:"기쁨",en:"JOY",type:"기본 감정",tone:"활성",shape:0,color:"#F2C94C",price:120,ml:30,desc:"좋은 일이 지금 내게 일어나고 있다는 마음.",property:"저점도 · 발포성",method:"희석형",experience:"joy"},
{id:"0002",name:"평온",en:"SERENITY",type:"기본 감정",tone:"안정",shape:1,color:"#8BBFAE",price:90,ml:30,desc:"지금 이 순간에 더할 것이 없다는 감각.",property:"저점도 · 고투명",method:"호흡형",experience:"calm"},
{id:"0003",name:"그리움",en:"LONGING",type:"복합 감정",tone:"회고",shape:2,color:"#879DD1",price:145,ml:30,desc:"지금은 닿을 수 없는 시간이나 사람을 향하는 마음.",property:"중점도 · 부유 입자",method:"개봉형",experience:"memory"},
{id:"0004",name:"용기",en:"COURAGE",type:"복합 감정",tone:"활성",shape:3,color:"#DE885A",price:160,ml:30,desc:"두려움이 있어도 한 발 내디딜 수 있는 마음.",property:"고점도 · 반투명",method:"휴대형",experience:"courage"},
{id:"0005",name:"안도",en:"RELIEF",type:"기본 감정",tone:"안정",shape:4,color:"#A7BDE3",price:85,ml:30,desc:"긴장이 끝났음을 몸이 먼저 알아차리는 순간.",property:"저점도 · 고투명",method:"호흡형",experience:"relief"},
{id:"0006",name:"호기심",en:"CURIOSITY",type:"기본 감정",tone:"활성",shape:5,color:"#C9A5E2",price:110,ml:30,desc:"아직 알지 못하는 무엇을 더 알고 싶은 마음.",property:"중점도 · 미세 결정",method:"개봉형",experience:"curious"},
{id:"0007",name:"슬픔",en:"SORROW",type:"기본 감정",tone:"내향",shape:6,color:"#526B9C",price:95,ml:30,desc:"소중한 것이 사라졌거나 닿지 않을 때의 마음.",property:"고점도 · 반투명",method:"희석형",experience:"sad"},
{id:"0008",name:"분노",en:"ANGER",type:"기본 감정",tone:"활성",shape:3,color:"#C55555",price:95,ml:30,desc:"지켜야 할 경계가 침범당했다고 느끼는 마음.",property:"고점도 · 발포성",method:"휴대형",experience:"anger"},
{id:"0009",name:"설렘",en:"ANTICIPATION",type:"복합 감정",tone:"활성",shape:0,color:"#EDA4B8",price:130,ml:30,desc:"다가오는 일이 아직 무엇인지 모르지만 기다려지는 마음.",property:"저점도 · 발포성",method:"개봉형",experience:"excite"},
{id:"0010",name:"경외감",en:"AWE",type:"복합 감정",tone:"확장",shape:5,color:"#A59BDF",price:170,ml:20,desc:"나보다 압도적으로 큰 무언가 앞에서 멈추는 마음.",property:"중점도 · 미세 결정",method:"시청각형",experience:"awe"},
{id:"0011",name:"아무도 모르게 해낸 일에 대한 뿌듯함",en:"QUIET PRIDE",type:"미명 감정",tone:"내향",shape:4,color:"#D8B47A",price:150,ml:15,desc:"알아주는 사람은 없어도 내가 알고 있는 성취.",property:"중점도 · 은은한 입자",method:"개봉형",experience:"pride"},
{id:"0012",name:"다시 돌아가고 싶지는 않지만 한 번쯤 보고 싶은 시절에 대한 그리움",en:"DISTANT NOSTALGIA",type:"미명 감정",tone:"회고",shape:2,color:"#AE98BC",price:190,ml:15,desc:"그 시절을 다시 살고 싶지는 않으나 한 번만 바라보고 싶은 마음.",property:"고점도 · 부유 입자",method:"개봉형",experience:"nostalgia"}
,
{id:"0013",name:"불안",en:"ANXIETY",type:"기본 감정",tone:"긴장",shape:6,color:"#9E8EB6",price:50,ml:30,desc:"아직 오지 않은 일을 미리 경계하는 마음.",property:"중점도 · 미세 입자",method:"개봉형",experience:"anxiety"},
{id:"0014",name:"의욕",en:"MOTIVATION",type:"기본 감정",tone:"활성",shape:3,color:"#E4A147",price:50,ml:30,desc:"어떤 일을 시작하고 싶어지는 작은 추진력.",property:"저점도 · 발포성",method:"휴대형",experience:"motivation"}
];
const CATEGORY_KEYS=["joy","calm","longing","courage","relief","curiosity","sorrow","anger","excitement","awe","pride","nostalgia","anxiety","motivation"];
const CATEGORIES=BASE_EMOTIONS.map((e,i)=>({id:CATEGORY_KEYS[i],name:e.name.length>15?(i===10?"뿌듯함":"향수"):e.name,color:e.color}));
BASE_EMOTIONS.forEach((e,i)=>Object.assign(e,{id:"B"+e.id,kind:"base",category:CATEGORY_KEYS[i],basePrice:i<10||i>11?50:100,stock:null}));
const SPECIALS=[
{id:"S0001",name:"시험 끝난 직후의 해방감",en:"RELEASE",category:"relief",shape:0,color:"#E5C965",desc:"마지막 문제지 위에 펜을 놓았을 때.",tag:"30분용 · 재입고 미정",property:"저점도 · 미세 기포",method:"희석형",experience:"relief",ml:30,basePrice:150},
{id:"S0002",name:"월요일을 견디는 평정심",en:"MONDAY",category:"calm",shape:1,color:"#8BBFAE",desc:"한 주의 첫 알람을 지나고도 남아 있는 평정.",tag:"월요일 특별 공급 · 점심까지",property:"고투명 · 저점도",method:"호흡형",experience:"calm",ml:30,basePrice:150},
{id:"S0003",name:"첫눈 볼 때의 설렘",en:"FIRST SNOW",category:"excitement",shape:2,color:"#DDA4C6",desc:"하얀 것이 내려오는 모습을 올려다본 순간.",tag:"겨울 한정 공급",property:"부유 입자 · 반투명",method:"개봉형",experience:"excite",ml:20,basePrice:150},
{id:"S0004",name:"이불 속 5분 더",en:"FIVE MINUTES",category:"calm",shape:4,color:"#B4C6D2",desc:"알람을 끄고 잠깐 세상을 미루는 마음.",tag:"5분 용량 · 환불 불가(설정)",property:"고점도 · 고투명",method:"호흡형",experience:"calm",ml:5,basePrice:150},
{id:"S0005",name:"금요일 퇴근 직전의 들뜸",en:"FRIDAY",category:"excitement",shape:5,color:"#F1B166",desc:"아직 퇴근하지 않았지만 이미 마음은 문밖.",tag:"금요일 특별 공급",property:"발포성 · 고투명",method:"개봉형",experience:"excite",ml:30,basePrice:150},
{id:"S0006",name:"내일이 오지 않았으면 하는 일요일 밤",en:"SUNDAY NIGHT",category:"anxiety",shape:6,color:"#9391B9",desc:"휴일의 마지막 한 시간을 붙잡고 싶은 마음.",tag:"일요일 저녁 특별 공급",property:"고점도 · 반투명",method:"개봉형",experience:"anxiety",ml:15,basePrice:150},
{id:"S0007",name:"올해도 어떻게든 살아냈다는 안도감",en:"YEAR END",category:"relief",shape:2,color:"#D4B193",desc:"완벽하지 않았지만 여기까지 왔다는 마음.",tag:"12월 한정 공급",property:"중점도 · 은은한 입자",method:"개봉형",experience:"relief",ml:30,basePrice:150}
].map(e=>({...e,type:"한정 감정",kind:"special",stock:null}));
const RECIPES={
"기쁨|슬픔":["애틋함","행복했던 순간이 지나갔음을 알 때의 마음."],
"그리움|안도":["다정한 작별","그립지만 잘 지나왔음을 아는 마음."],
"기쁨|평온":["충만함","더 바라는 것 없이 지금이 충분한 마음."],
"분노|슬픔":["억울함","아픈 마음을 어디에 두어야 할지 모르는 마음."],
"슬픔|평온":["고요한 체념","슬픔을 없애기보다 그대로 받아들이는 마음."],
"그리움|기쁨":["따뜻한 향수","되돌아갈 수 없는 기억이 오히려 미소를 만드는 마음."],
"설렘|용기":["벅찬 결의","새로운 길이 기대되고 두려워도 가고 싶은 마음."],
"호기심|경외감":["경이","아직 알지 못하는 세계가 놀라운 마음."],
"기쁨|분노":["통쾌함","막혀 있던 마음이 해소되는 기분."],
"용기|슬픔":["조용한 결심","마음이 아파도 내일을 향해 나아가려는 마음."],
"설렘|슬픔":["희망","지금은 슬퍼도 앞으로는 다를 수 있다고 느끼는 마음."],
"설렘|불안":["고백 직전","기대하는 마음과 떨리는 마음이 같은 순간에 있는 상태."],
"그리움|불안":["떠나보내기 어려운 마음","기억을 놓치고 싶지 않지만 그것을 떠올리는 게 걱정되는 상태."],
"용기|분노":["결의","지키고 싶은 것을 위해 움직이려는 마음."],
"평온|의욕":["꾸준함","서두르지 않고도 계속해 보고 싶은 마음."]
};
const CART_RULES=[
["excitement","anxiety","고백 직전에 자주 관찰되는 조합입니다."],
["longing","sorrow","새벽 시간대 개봉에 유의하십시오."],
["courage","anger","행동 전 충분한 교반을 권장합니다."],
["calm","motivation","정해진 속도 없이 꾸준히 진행할 수 있는 조합입니다."],
["joy","longing","웃다가 울 수 있습니다."],
["joy","sorrow","애틋함으로 조제될 가능성이 있는 조합입니다."],
["relief","anxiety","상호 감정은 자동 상쇄되지 않습니다."]
];
