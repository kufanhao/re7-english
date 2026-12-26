// Public references only. Each work keeps a separate, stable ID for local progress.
// Chapter times follow the linked playthrough, in story order.
const residentTitle=(id,title,subtitle,slug,transcript,files)=>({
  id,title,subtitle,art:id,
  full:'https://game-scripts-wiki.blogspot.com/'+transcript+'-full-transcript.html',
  files:'https://www.evilresource.com/resident-evil-'+files+'/files',
  script:'https://www.dawnborn.com/game-transcripts/resident-evil-'+slug+'-game-transcript-all-dialogues/'
});
const seriesCatalog=[
  {
    id:'resident',title:'生化危机',subtitle:'RESIDENT EVIL',art:'re7',
    works:[
      residentTitle('re7','生化危机 7','Resident Evil 7: Biohazard','7-biohazard','2018/12/resident-evil-7','7'),
      residentTitle('re2','生化危机 2 重制版','Resident Evil 2','2-remake','2019/07/resident-evil-2-2019','2-remake'),
      residentTitle('re3','生化危机 3 重制版','Resident Evil 3','3-remake','2020/04/resident-evil-3-2020','3-remake'),
      residentTitle('re8','生化危机 8：村庄','Resident Evil Village','8-village','2021/05/resident-evil-8-village','village'),
      residentTitle('re4','生化危机 4 重制版','Resident Evil 4','4-remake','2023/05/resident-evil-4-remake','4-remake'),
      residentTitle('re9','生化危机 9：安魂曲','Resident Evil Requiem','9-requiem','2026/03/resident-evil-requiem','requiem')
    ]
  },
  {
    id:'uncharted',title:'神秘海域',subtitle:'UNCHARTED',
    works:[
      {
        id:'uc4',title:'神秘海域 4：盗贼末路',subtitle:"Uncharted 4: A Thief’s End",
        script:'https://game-scripts-wiki.blogspot.com/2019/02/uncharted-4-thiefs-end-full-transcript.html',
        video:'uF_iEAt7x0M',
        places:['暴风雨中的海上追逐','孤儿院屋顶','巴拿马监狱','河底打捞','内森的家','山姆的越狱故事','意大利拍卖会','逃出庄园','苏格兰墓园','教堂地下','马达加斯加山路','集市与钟楼','海岛探险','海滩遇险','废弃城镇','宝藏大厅','童年的旧宅','山间升降机','新德文','地下通道','海盗船墓地','山洞里的陷阱','船舱决斗','海边的家'],
        times:'0:00 4:29 19:52 53:35 1:06:42 1:23:35 1:40:20 2:13:17 2:33:00 3:26:23 4:06:32 4:50:41 5:45:41 6:19:17 6:48:28 7:14:25 7:34:57 8:05:25 8:54:39 9:37:49 10:00:07 10:32:26 10:44:27 11:11:59',
        label:i=>i===0?'序章':i===23?'尾声':'第 '+i+' 章',
        fragment:i=>i?'#ch'+i:''
      },
      {
        id:'ucll',title:'神秘海域：失落的遗产',subtitle:'Uncharted: The Lost Legacy',
        script:'https://game-scripts-wiki.blogspot.com/2018/07/uncharted-lost-legacy-full-transcript.html',
        video:'rqhCU4icDUI',
        places:['集市与大桥','封锁区','阿萨夫的办公室','前往山区','西高止山脉','古都遗迹','废墟中的象群','地下古城','铁路桥','追赶列车'],
        times:'0:00 5:46 15:11 31:37 49:35 2:38:53 3:17:05 3:42:24 4:35:09 5:12:52',
        label:i=>i?'第 '+i+' 章':'序章',
        fragment:i=>i?'#:~:text=Chapter%20'+i+'%3A':''
      }
    ]
  },
  {
    id:'tlou',title:'最后生还者',subtitle:'THE LAST OF US',
    works:[
      {
        id:'tlou1',title:'最后生还者 第一部',subtitle:'The Last of Us Part I',
        script:'https://gamefaqs.gamespot.com/ps3/652686-the-last-of-us/faqs/68485',
        video:'YEJtlcZayIk',
        times:'0:00 17:44 1:08:29 2:18:12 3:33:40 5:31:24 6:26:33 7:07:43 7:45:24 8:54:37 9:25:56 9:50:01',
        names:['家乡','隔离区','外围','比尔的小镇','匹兹堡','郊区','汤米的水坝','大学','湖畔度假村','巴士站','火萤实验室','杰克逊']
      },
      {
        id:'leftbehind',title:'最后生还者：遗落',subtitle:'The Last of Us: Left Behind',
        script:'https://www.naughtydog.com/podcasts/thelastofus/en/ep-03',excerpt:true,
        guides:{
          0:'https://primagames.com/news/last-us-left-behind-complete-walkthrough-chapter-1-back-flash-how-evade-clicker',
          1:'https://www.gamerguides.com/the-last-of-us-part-i/guide/left-behind-dlc/walkthrough/chapter-2-mallrats/',
          2:'https://primagames.com/news/last.us.left.behind.complete.walkthrough.chapter.3.so.close.how.escape.generator.room',
          4:'https://www.gamerguides.com/the-last-of-us-part-i/guide/left-behind-dlc/walkthrough/chapter-5-the-enemy-of-my-enemy'
        },
        video:'QUyfWuvgAVY',
        times:'0:00 11:37 28:16 39:30 1:04:17 1:18:34',
        names:['转瞬之间','商场漫游','近在咫尺','游戏时光','敌人的敌人','逃离商场']
      },
      {
        id:'tlou2',title:'最后生还者 第二部',subtitle:'The Last of Us Part II',art:'tlou2',
        script:'https://game-scripts-wiki.blogspot.com/2020/10/the-last-of-us-part-ii-full-transcript.html',
        video:'IT_ak2zc860',
        times:'0:10 2:18:19 6:37:16 10:30:50 12:12:35 12:34:55 16:32:33 19:05:18 21:14:16 21:41:40 23:13:22',
        names:['杰克逊','西雅图 第一天','西雅图 第二天','西雅图 第三天','公园','西雅图 第一天','西雅图 第二天','西雅图 第三天','农场','圣塔芭芭拉','尾声']
      }
    ]
  }
];
const works=seriesCatalog.flatMap(series=>series.works.map(work=>{
  const times=work.times?.split(' ')||[];
  const chapters=sceneIndex[work.id].map(({label,slug,files,rows},i)=>{
    const guide=work.guides?.[i];
    return {
      place:work.places?.[i],
      label:label||work.label?.(i)||'第 '+(i+1)+' 章'+(work.names?' · '+work.names[i]:''),
      seconds:times[i]?.split(':').reduce((n,part)=>n*60+Number(part),0),
      url:files||guide||(slug?work.script+slug+'/':work.script),
      fragment:work.fragment?.(i)||'',
      source:files?'英文文件':guide?'英文攻略':work.excerpt?'官方对白节选':'英文稿',
      rows
    };
  });
  return {...work,series:series.id,art:work.art||series.id,chapters};
}));
