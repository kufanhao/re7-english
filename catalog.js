// Public references only. Each work keeps a separate, stable ID for local progress.
// Chapter times follow the linked playthrough, in story order.
const seriesCatalog=[
  {
    id:'uncharted',title:'神秘海域',subtitle:'UNCHARTED',
    works:[
      {
        id:'uc4',title:'神秘海域 4：盗贼末路',subtitle:"Uncharted 4: A Thief’s End",
        script:'https://game-scripts-wiki.blogspot.com/2019/02/uncharted-4-thiefs-end-full-transcript.html',
        video:'uF_iEAt7x0M',
        times:'0:00 4:29 19:52 53:35 1:06:42 1:23:35 1:40:20 2:13:17 2:33:00 3:26:23 4:06:32 4:50:41 5:45:41 6:19:17 6:48:28 7:14:25 7:34:57 8:05:25 8:54:39 9:37:49 10:00:07 10:32:26 10:44:27 11:11:59',
        label:i=>i===0?'序章':i===23?'尾声':'第 '+i+' 章',
        fragment:i=>i?'#ch'+i:''
      },
      {
        id:'ucll',title:'神秘海域：失落的遗产',subtitle:'Uncharted: The Lost Legacy',
        script:'https://game-scripts-wiki.blogspot.com/2018/07/uncharted-lost-legacy-full-transcript.html',
        video:'rqhCU4icDUI',
        times:'0:00 5:46 15:11 31:37 49:35 2:38:53 3:17:05 3:42:24 4:35:09 5:12:52',
        label:i=>i?'第 '+i+' 章':'序章',
        fragment:i=>i?'#:~:text=Chapter%20'+i+'%3A':''
      },
      {
        id:'uc1',art:'trilogy',title:'神秘海域 1：德雷克的宝藏',subtitle:'Uncharted: Drake’s Fortune',
        script:'https://www.neoseeker.com/uncharted-drakes-fortune/faqs/162922-script.html',
        video:'prpAKRKYn-I',
        times:'0:00 9:21 26:48 46:45 1:11:35 1:25:41 1:42:13 1:47:43 1:56:52 2:07:56 2:14:19 2:23:49 2:30:55 2:49:32 2:58:41 3:10:32 3:22:04 3:28:52 3:33:19 3:50:18 4:00:54 4:06:32'
      },
      {
        id:'uc2',art:'trilogy',title:'神秘海域 2：纵横四海',subtitle:'Uncharted 2: Among Thieves',
        script:'https://gamefaqs.gamespot.com/ps3/955125-uncharted-2-among-thieves/faqs/58428',
        video:'IaLm6jzhfls',
        times:'00:00 14:07 38:43 51:24 1:08:33 1:19:38 1:34:42 1:43:16 1:48:53 1:56:14 2:01:05 2:09:40 2:18:45 2:25:05 2:32:51 2:39:28 2:47:38 3:00:26 3:14:37 3:21:06 3:28:53 3:33:53 3:58:35 4:23:05 4:38:46 4:58:49'
      },
      {
        id:'uc3',art:'trilogy',title:'神秘海域 3：德雷克的诡计',subtitle:'Uncharted 3: Drake’s Deception',
        script:'https://game-scripts-wiki.blogspot.com/2019/08/uncharted-3-drekes-deception-full.html',
        video:'dsiPpjKoEes',
        times:'0:00 11:00 21:48 34:09 48:06 1:10:58 1:38:48 1:53:29 2:23:28 2:51:46 3:02:11 3:38:54 4:01:02 4:06:31 4:15:23 4:26:43 4:40:43 4:45:22 4:57:00 5:12:55 5:32:00 5:45:32'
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
const works=seriesCatalog.flatMap(series=>series.works.map(work=>({
  ...work,series:series.id,art:work.art||series.id,
  chapters:work.times.split(' ').map((time,i)=>({
    label:work.label?work.label(i):'第 '+(i+1)+' 章'+(work.names?' · '+work.names[i]:''),
    seconds:time.split(':').reduce((n,part)=>n*60+Number(part),0),
    fragment:work.fragment?.(i)||''
  }))
})));
