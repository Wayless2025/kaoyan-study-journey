# ODYSSEY · 11408

一个不断生长的考研宇宙。GitHub Pages 从仓库的真实归档生成星图，同一份数据也用于搜索、成绩曲线、打卡和日记。界面与场景规则见 [ODYSSEY 设计规范](DESIGN_SYSTEM.md)。

## 从晨昏线出发

- 首页默认跟随虚拟相机巡航。拖动地平线或用方向键改变机位，聚焦画布后按 Home 复位。右下角取景器可以隐藏界面，Esc 恢复。页脚数字是机位星下点和距地球参考球面的高度。
- 进入[学习星图](https://wayless2025.github.io/kaoyan-study-journey/#star-chart)，拖动环绕，用滚轮或双指缩放。点学科可看近轨、成绩曲线和原图。途中可以改道、返回或跳过。
- 抵达行星时，相机会按星历尝试把卫星和探测器一起纳入视野。拖动或缩放可接管镜头。标注会跟随天体，画外方向和行星遮挡单独标明。点名称追踪，按 Esc 回到原视角。火星还标出毅力号的公开驻点。近轨默认压缩间距，精确距离看数字，缩放比例可在「观测天体」中切换。
- [近地回顾](https://wayless2025.github.io/kaoyan-study-journey/#orbit/english) 在地球旁自动展示国际空间站和哈勃。点击空间站回看某一天的日记、打卡和练习。点击哈勃对照同一年阅读一刷与二刷的答对题数。完整年份按四篇总数对比，其余仅比较两次都有记录的同篇阅读。模型特写和学习日期独立于天体坐标。
- 模型旁的「随轨飞行」在当前星历有效时出现。也可以展开「观测天体」，分别选择国际空间站或哈勃。按住拖动改变视线，Home 复位，Esc 返回。加速档每秒模拟 120 秒，「看日出」以 5 倍速度预演日出前后。模拟期间改用参考云图。
- [背诵航迹](https://wayless2025.github.io/kaoyan-study-journey/#orbit/trail)可以直接点选日期。浅蓝点代表英语打卡，暖金点代表当天包含政治。用滑杆逐条翻阅，也可以从[日志中继站](https://wayless2025.github.io/kaoyan-study-journey/#orbit/logs)按日期选诗、读原文。
- [初试太阳](https://wayless2025.github.io/kaoyan-study-journey/#orbit/exam)可以切换 HMI 可见光与 AIA 30.4 nm 极紫外伪彩色。向地面的有效观测标注北京时间。历史回放、过期或缺测时注明示意来源，日冕为渲染增强。
- 进入网站即使用极致画质。所有屏幕使用同一套渲染设置，帧率仅用于诊断。

## 观测与学习记录

- 星图默认进入「学习宇宙」。四科分别以水星、地球、火星和土星作为观测地点，标签显示各科可定位作品数量，悬停可看近期成绩。「电影观测」按观测比例还原日心布局。「真实比例」统一换算天体半径和日心距离，背景星光和位置指示保留屏幕曝光与尺寸调整。
- 地球近轨可观测月球、国际空间站和哈勃空间望远镜，水星近轨可查看贝皮科伦坡号，火星近轨有火卫一、火卫二与火星勘测轨道飞行器，土星近轨展示土卫一、土卫二和土卫六。轨迹取自 JPL、NASA 和 CelesTrak 公开数据，页面以位置和速度插值计算。近轨视图默认压缩天体间距并放大小型航天器。[JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) · [NASA 国际空间站星历](https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.txt) · [CelesTrak 哈勃轨道](https://celestrak.org/NORAD/elements/table.php?FORMAT=2le&GROUP=science)
- 「观测影像」接入 DSCOVR 的地球全盘影像、毅力号原图和 SDO 的太阳极紫外影像。地球和火星影像显示拍摄时间，实时访问异常时使用标有时间的站点缓存。土星入口指向卡西尼号历史观测，水星入口指向 ESA 任务速览。[NASA EPIC](https://epic.gsfc.nasa.gov/) · [NASA 毅力号原图](https://mars.nasa.gov/mars2020/multimedia/raw-images/) · [NASA SDO](https://sdo.gsfc.nasa.gov/data/) · [ESA 贝皮科伦坡号任务速览](https://bepicolombo.esac.esa.int/bscs-qla/home)
- 学科近轨的「学习标记」默认开启，可随时隐藏。选中月球、航天器或毅力号驻点时，学习航标隐去以留出观测画面。只有进入「时间航行」时，天文场景才随学习日期回放，近期云层和航天器样本在历史回放中停用。
- 远景的 12,316 颗恒星按 Hipparcos 的位置、星等、色指数、自行和视差逐颗绘制。银河柔光采用 NASA 星空资料。太阳系内运动产生的恒星视差很小，近景天体提供航行中的空间层次。[ESA Hipparcos 星表](https://vizier.cfa.harvard.edu/viz-bin/VizieR?-source=I%2F239%2Fhip_main) · [NASA SVS 星空资料](https://svs.gsfc.nasa.gov/4851/)
- 恒星颜色用 B−V 色指数估算色温，将近似黑体谱积分到 CIE XYZ 后转换为屏幕颜色。亮度仍由星表的视星等控制。[Ballesteros 色温估计](https://arxiv.org/abs/1201.1809) · [CIE 色匹配函数拟合](https://jcgt.org/published/0002/02/01/)
- 星光曝光随视野中行星的大小、相位、几何反照率与日心距离平滑变化，飞到较暗的视角时可见度逐渐提高。[NASA 几何反照率表](https://ntrs.nasa.gov/api/citations/20205010996/downloads/20205010996%20-%20poster-Harman_Retrospective_Observations.pdf#page=1)
- 按 COBE/DIRBE 拟合的行星际尘埃密度计算黄道光。场景按观测位置更新散射积分，相机在同一观测位置转动时复用计算结果。可见光相函数与曝光为渲染近似。[COBE/DIRBE 尘埃模型](https://arxiv.org/abs/astro-ph/9806250)
- 在「观测天体」里选中目标后可播放轨迹，速度随天体周期调整。回放显示北京时间并在公开星历的连续段末尾暂停，可以一键回到当前时刻。
- 随轨镜头使用公开星历段内的位置及其三次 Hermite 插值的速度。星下点采用地固坐标和 WGS 84 椭球近似，高度为距半径 6378.137 km 参考球面的距离。镜头朝向依据轨道切线与本地竖直方向设置，属于虚拟取景。太阳中心视线越过参考球面时计为几何日出，搜索限制在当前连续轨段内的约一圈，忽略折射、地形和扁率影响。观测时刻以北京时区显示。[NASA ISS 轨迹说明](https://www.nasa.gov/spot-the-station/)
- 国际空间站和哈勃的「地面航迹」把各采样时刻的轨道点换算到地固坐标，沿地球表面描出星下点经过的位置。空心标记随当前或者回放时刻移动。[NGA WGS 84](https://earth-info.nga.mil/?action=wgs84&dir=wgs84)
- 火星的「毅力号地面位置」飞向 NASA 行进地图公布的最近驻点，显示其经纬度和火星日。观测影像继续标注各张照片的拍摄日期。[NASA 毅力号行进地图](https://science.nasa.gov/mission/mars-2020-perseverance/location-map/)
- 近轨的「真实间距」使选定行星的半径与卫星到行星中心的距离采用同一换算倍率，旁边显示星历的公里数。放大后的航天器和部分小卫星便于观察，整幅星图的「真实比例」使用统一的日心尺度。JPL 数值星历采用日心 J2000 黄道参考面，位置和速度使用 AU 与 AU／日。

## 艺术方向

ODYSSEY 以高端天文观测与数字星图为主，保留学科记录、试卷原图与备考日志的独立入口。以专业天文影像确定材质、照明和构图，以真实数据组织空间与档案。

- 首页从地球地平线上方掠过，镜头滚转、太阳方向和地面自转共同塑造视野。大气沿视线分段积分，在切点附近集中采样。观测云图投影到三个示意高度，按视线叠加遮挡和透射。实际云高未由云图提供。海面反射、近地大气透射和屏幕曝光采用实时渲染近似。[NASA 轨道摄影](https://svs.gsfc.nasa.gov/31347/) · [NASA 低轨日出照片](https://eol.jsc.nasa.gov/SearchPhotos/photo.pl?frame=22&mission=STS052&roll=23)
- 首页在日地连线周围比较 96 个候选机位，依据历史夜光分布选择取景方向。此过程只选机位，保留天体方向与日期。日轮角半径取自日地距离，按相机视线与地球的切点高度估算消光。日晕和镜头散光属于画面处理。
- 首页默认以小幅曲线巡航，让地表和地平线在数秒内产生可见视差。页脚可启停巡航，系统启用减少动态效果时默认使用固定镜头。示意学习航标按展示速度移动，天体星历、观测时刻及历史回放日期保持各自的时间计算。
- 地表、云和大气共享预积分的瑞利、气溶胶与臭氧光程表。海面高光参考 Cox–Munk 斜率模型，使用固定 6 m/s 参考风速。[Cox–Munk 海面高光](https://ntrs.nasa.gov/api/citations/19950025799/downloads/19950025799.pdf#page=52) · [预计算大气散射](https://ebruneton.github.io/precomputed_atmospheric_scattering/index.html)
- 学习星图按四科布置示意空间坐标、视深和角直径。真题、模拟题和其他作品分别用方点、圆点和菱点标记，行星材质与日照继续采用时间对应的星历。真实天然卫星和航天器在观测模式及学科近轨中显示。三种模式各自记住环绕与缩放位置。电影模式提供地球晨昏线、土星环面、太阳与日冕机位和纯观测开关。纯观测可以继续拖动、缩放，按 Esc 或点击恢复界面退出。[NASA Eyes](https://eyes.nasa.gov/apps/solar-system/) · [JPL 轨道浏览器](https://cneos.jpl.nasa.gov/ov/)
- 真实比例模式可以查看模型 UTC 时刻、四颗行星的日心距离以及 1、5、10 AU 参考环。进入近景后使用观测比例。数值星历有效区间以外，面板标出平均轨道根数近似。[JPL Horizons 手册](https://ssd.jpl.nasa.gov/horizons/manual.html)
- 太阳光球使用向地 SDO／HMI 连续谱盘面，按采集时的地球相对方向投影。历史 AIA 304 图辅助模拟盘面亮度，极紫外原始影像仍可查看。盘外日冕使用太阳轴和径向衰减组织亮度，流线和增强曝光属于示意。土星的大气层与扁球本体共轴，环影采用有限太阳角直径和像素足迹。[NASA 白光日冕](https://science.gsfc.nasa.gov/attic/eclipse2017.gsfc.nasa.gov/origin-corona%27s-light.html)
- 月球近景保留地月同框，空间站与哈勃分别按照母星相对方位、航天器尺寸和太阳方向取景。土星用环带建立画面纵深。日志中继站采用 NASA 的 TDRS 模型，属于个人档案的叙事地点。
- 学习航标按合集共享低饱和颜色。近景按题型加载火卫一或火卫二改编的岩质网格，学习记录采用独立信标。作品 ID 决定自转初相、速度与外形比例。成绩模式独立使用蓝至金的标尺。考试档案打开时，相机给桌面侧栏或手机底部档案留出空间。
- 画面以深空黑、银白和低饱和暖光为主。真实观测入口、学习航标和日期提示均使用中文标签。单次档案优先展示分数、作答日期与原图，任务档案统一处理检索、筛选和缩略图。

## 运行

在仓库根目录运行：

```sh
cd site
npm ci
npm test
npm run build
npm run serve
```

然后打开 `http://127.0.0.1:4179/`。部署产物是 `site/dist/`，可以由普通 HTTP 静态服务器提供。自动发布工作流只部署这个目录。

## 实现

| 文件 | 负责内容 |
| --- | --- |
| `src/space/worlds.js` | 行星表面、IAU 自转、多层云图投影、大气积分、扁球土星与环面遮挡 |
| `src/space/scene.js` | 一个 Three.js 场景和渲染循环，J2000 星空、可切换比例的观测星图、真实日期的打卡航迹 |
| `src/space/compositions.js` | 近地地平线的摄影机位和四科学习星图的空间构图 |
| `src/space/ephemeris.js` | 运动插值、开普勒方程、天体朝向、卫星周期和食相计算 |
| `src/space/ephemeris-vectors.json` | 四颗行星日心黄道坐标与速度，单位 AU 与 AU/日 |
| `src/space/study-markers.js`、`models.js` | 按合集组织光点和轨道，点选时加载岩质网格，共用按需模型解码 |
| `src/records.js` | 共享筛选、日期优先级、作品链接与确定性的轨道参数 |
| `src/timeline.js` | 读取真实作品、打卡和日记日期，支持跳转、逐日回放和打开当天记录 |
| `src/space/flight.js` | 按时间更新的可中断相机轨迹、速度衔接、四元数插值、跳过与回到原星图 |
| `src/space/vantage.js`、`sunrise.js` | 晨昏线机位、太阳视角及地平遮挡 |
| `src/space/orbital-pass.js` | 取星历位置和插值速度确定机位与朝向，计算下次几何日出 |
| `src/space/trail.js`、`src/journal.js` | 地球公转轨迹、打卡落点、按日期查看记录 |
| `src/space/texture-slot.js`、`src/quality-menu.js` | 分级纹理替换与回收、实际分辨率显示 |
| `src/texture-worker.js`、`src/space/decoder.js` | 在后台顺序解码大图，按原始像素网格转交显卡 |
| `src/space/companion-view.js`、`src/space/locators.js` | 根据实时位置取景，判断遮挡并在视口内放置标记 |
| `src/space/quality.js` | 计算硬件允许的原生像素比并记录帧间隔 |
| `src/space/portraits.js` | 在同一 WebGL 画布中展示航天器特写，复用轨道模型 |
| `src/orbit-stories.js`、`src/story-reader.js` | 按日期串联学习记录，按同卷同篇对照两轮阅读 |
| `src/app.js`、`style.css` | 航行状态、悬浮信息、键盘入口和 WebGL 降级 |
| `src/archive.js` | 作品索引、单次记录侧栏、同类同满分成绩曲线、打卡与日记 |
| `src/image-reader.js` | 站内读取原图，支持翻页、缩放、拖动和加载重试 |
| `scripts/data.mjs` | 从原归档生成浏览器数据，保留阅读一刷、二刷及手工补录 |
| `scripts/check-orbits.mjs` | 在独立临时目录验证新增、去重、修正和既有轨道稳定性 |
| `mission.json` | 教育部初试日期来源及可补录的初试、复试、录取结果 |
| `scripts/build.mjs` | 将 HTML 层与动态加载的三维模块打包，并保留许可证 |

- 作品归档继续使用现有的 `archive-manifest.json`。构建按作品 ID 去重、生成空间索引并检查原图路径。新作品归档并提交后，GitHub Actions 会核验并部署，学习标记随数据自动出现。
- 构建从已有原图生成 176×192 的 WebP 封面。详细档案打开后才请求原图。发布包内为原图预留 300 MiB，超出时使用原仓库地址。Git 中仍共用同一份原图。
- 星图只为空间映射中的四科记录绘制节点。历程记录可在档案或时间航行中查阅。星图按科目和类型筛选时，同时更新节点与可定位计数。
- 档案中点记录标题查看详情，返回检索时恢复筛选条件、滚动位置和焦点。点击原图会打开站内阅读器，支持方向键翻页、鼠标拖动、双指缩放和打开原文件。
- 「学习标记」为四科作品提供光点与停靠点。真题、模拟卷、专项和错题各有轨道带，「开始冲刺」为学习航标。标记沿稳定的系列示意轨道运行，包含基于母星引力及 J₂ 的简化进动。历程类作品仍可在时间轴与任务档案中查阅。[NASA 轨道摄动公式](https://ntrs.nasa.gov/citations/20010084958) · [NASA 行星引力参数](https://nssdc.gsfc.nasa.gov/planetary/planetfact.html) · [Cassini 土星引力测量](https://pds-atmospheres.nmsu.edu/data_and_services/atmospheres_data/Cassini/sci-saturn.html)
- 时间航行优先使用实际作答日期，缺失时按公开发布日显示标记。作品详情仍分别展示作答日、发布日和用时。打卡和日记保留其所属学习日。
- 时间滑杆可停在任意日。连续播放只播放有活动的日期，打开当天记录后暂停，关闭记录后仍显示所选日期。
- 星图可以展开「航行目录」，飞抵学科后可以展开「查找考试记录」，筛选与星图联动。作品地址 `#work/作品ID` 可直接进入停靠点，`#record/作品ID` 可分享档案。按 `/` 进入快速搜索。
- 每个打卡日按北京时间正午的地球日心位置落点，日期取自档案。全年参考线另行采样，不为缺失日补点。天体尺寸放大以方便观察。每个应用保留自己的数量口径。
- 成绩曲线按科目、训练种类、系列及相同满分分组。日期优先采用作答日，缺失时采用发布日并显示来源。图上的点可以用方向键选择，回车打开对应记录。
- 学科近轨使用下拉框选择可比较的成绩口径，包括整卷和不同专项。阅读单篇、整套和二刷各有自己的分组。数三的原始表达式单独显示，如 `145-5` 对应得分 140、适用满分 145。
- 首屏用预览图过渡，同时加载硬件支持的最高分辨率。地表、夜光和银河最高 8K，云层优先读取 NOAA 的 4999 × 3000 原始格网，极区和缺测区混入参考云纹理。大图请求失败后自动重试一次，恢复联网时重新请求缺图。替换失败时保留已载入的纹理，替换成功后释放旧图。请求 WebGL 多重采样，实际抗锯齿由浏览器和驱动决定。
- 画布像素比跟随屏幕并受 WebGL 绘图区上限约束。启用现有最高规格贴图、完整星表、显卡支持的最高各向异性过滤和近景卫星原模型。行星球面为 160 × 112 段，土星环为 384 段。地球与火星大气积分加密到 24 段，黄道光使用 640 × 320 缓冲与 48 段积分。该档锁定画质，保留用户的减少动态效果设置。
- 首次展现后在空闲帧尝试预编译即将访问的材质。切到归档面板、后台标签和减少动态效果时，会暂停或改用按需重绘。
- 软件渲染同样使用完整效果，性能可能受限。WebGL 不可用时仍可浏览档案。开发者可用 `window.odysseyDiagnostics({physics:true})` 查看实际绘图区、已绑定贴图尺寸、星表数量和帧间隔。
- 没有常驻全屏 Bloom 或第三方滚动接管。辉光来自行星边缘散射与星体局部发光，色调映射采用 ACES，输出采用 sRGB。
- 配乐默认静音。要搭配《Teenage Dreams》预览，在右下角打开「配乐」，选择自己的音频文件。文件由本次打开的页面在浏览器内播放。移动端星图支持拖动和双指缩放，桌面支持滚轮、方向键和加减键。

## 研究与边界

- [Lusion](https://lusion.co/) 的案例和页面以动线和视觉主题引导浏览。保留全屏共同舞台，削弱分栏与模板式框架。
- [Techinz Galaxy Portfolio](https://github.com/techinz/galaxy-portfolio) 的场景管理保存退出前相机状态，另有虚拟场景预编译。本站保留一个场景和一套相机，并在离开星图时保存其视角。其个人非商业许可不适合当作本仓库的通用代码授权，未复制其中实现。
- [Bruno Simon](https://bruno-simon.com/) 将进入某处与查看内容关联。这里把飞抵对应行星与打开该科真实观测数据关联。
- [NASA Eyes](https://eyes.nasa.gov/apps/solar-system/) 提供可围绕目标探索的空间关系。本站按视角与距离切换信息密度，将真实考研日期嵌入叙事。
- [Splatlas](https://splatlas.space/) 展示了太阳照明、星环和真实地貌的重要性。此处使用有明确授权的行星纹理与本项目 Shader，以控制浏览器成本。
- [Codrops 的 3D 动效案例](https://tympanus.net/codrops/2025/11/19/how-to-build-cinematic-3d-scroll-experiences-with-gsap/) 提供了镜头与排版统一的参考。本站直接以真实时间差控制轨迹，保留浏览器默认键盘行为。
- 天然卫星共享球体几何，点选时按需加载官方近景模型。学习标记按科目合批绘制。[Three.js Points](https://threejs.org/docs/pages/Points.html)
- 光照使用各行星指向太阳的实际方向。地表、云层与土星环用太阳圆面的可见比例计算直射光。太阳的视半径随日心距离变化，晨昏线上太阳圆面升出地平线的部分也参与计算。[NASA 食相几何说明](https://science.nasa.gov/eclipses/geometry/) · [NASA 技术报告](https://ntrs.nasa.gov/citations/20170003689)
- 公转时，太阳照明随实际日心距离的平方反比变化。各行星的镜头曝光以本身的轨道半长轴为参考，保留地貌细节与同一行星接近或远离太阳时的变化。[NASA JPL 太阳照明与距离](https://www.jpl.nasa.gov/edu/resources/lesson-plan/calculating-solar-power-in-space/)
- 土星环用 Cassini UVIS 的径向法向光学厚度计算透光率和环影。视角在向阳面与背阳面之间变换时，着色器分别计算单次反射和透射。径向贴图由 `scripts/build-ring-profile.py` 从四份 PDS 数据表生成，构建时直接读取已保存的 WebP。源数据和配色见 [素材与许可证](素材与许可证.md)。[NASA《The Rings of Saturn》](https://www.nasa.gov/wp-content/uploads/2018/03/rings-of-saturn-2018-review-chapter.pdf)
- 初试恒星优先将 SDO AIA 30.4 nm 的最近观测投到向地一侧。按拍摄时的地球星历方向与太阳极轴配准，观测影像页单独标注投影数据的拍摄时间。背面、历史回放或观测过期时采用历史极紫外全太阳图，差速旋转采用光球多普勒观测的纬度模型。[Helioviewer API](https://api.helioviewer.org/docs/v2/) · [NASA SVS 全太阳图](https://svs.gsfc.nasa.gov/30362) · [Snodgrass 与 Ulrich 的太阳自转研究](https://articles.adsabs.harvard.edu/pdf/1990ApJ...351..309S)
- 飞抵行星或太阳后，背景行星按相对当前母星的实际距离与半径确定视大小。目标近景采用观测比例，星图的「真实比例」保持统一距离换算。远处学科的学习标记随运镜隐去，回到学习星图后恢复。
- 火星大气采用可见尘埃的简化高度分布和前向散射近似。逆光时太阳方向附近偏蓝，普通视角以暖色尘埃为主。[NASA 火星彩色日落观测](https://science.nasa.gov/photojournal/color-variations-in-the-sky-at-sunset/) · [火星大气的前向散射测量](https://pmc.ncbi.nlm.nih.gov/articles/PMC12448084/)
- 水星地表使用 Hapke 反射近似，参数来自 MESSENGER 广角相机 E、D、C 滤波器。在近零相角时呈现颗粒表面的对日增亮。保留电影化曝光与观测贴图的纹理。[NASA PDS 水星光度参数](https://pds.nasa.gov/ds-view/pds/viewProfile.jsp?dsid=MESS-H-MDIS-5-RDR-RTM-V1.0)
- 实跑 Three.js 的法线贴图与光泽材质示例，结合 NASA 摄影确定地表、边缘和暗部的曝光关系。作品索引与空间标签分别使用同一套银白、暖灰和深空底色，缩放和日期等控件仍由 HTML 提供。[Three.js 法线贴图示例](https://threejs.org/examples/webgl_materials_normalmap_object_space.html) · [Igloo 创作团队案例](https://www.awwwards.com/igloo-inc-case-study.html)

### 天体运动与显示比例

- 真实天体模式取设备所示的当前 UTC，学习时间航行使用所选日的北京时间正午。学习标记在浏览时平缓推进。行星轴向和自转使用 IAU 主项参数。[NAIF PCK00011](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc)
- 行星中心取自 Horizons，以太阳为原点，使用 J2000 黄道坐标。表格为 2026 年 1 月 1 日至 2028 年 1 月 2 日的逐日位置和速度，采用 Hermite 插值，表外使用 JPL 长期轨道要素近似。轨道参考线由该日的位置和速度计算。[Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html) · [JPL 轨道要素](https://ssd.jpl.nasa.gov/planets/approx_pos.html)
- 水星和火星地表定向采用 PCK00011 的周期修正项，分别计算极轴与本初子午线。系数由 `scripts/build-body-orientation.py` 从原始内核提取。[NAIF PCK00011](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc)
- 月球近景依 NAIF 的极轴、本初子午线与 13 组天平动项定向。土卫一近景使用 NASA 的带纹理与法线模型。[NAIF PCK00011](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc) · [NASA 土卫一模型](https://science.nasa.gov/resource/mimas-3d-model/)
- 土卫六近景以视线积分绘制橙色主雾和蓝色高空薄雾，随太阳方向呈现顺光和逆光。薄雾高度随季节变化，站内采用固定的 450 公里近似。[卡西尼自然色观测](https://science.nasa.gov/resource/highlighting-titans-hazes/)
- 地球近景按 NOAA GMGSI 的红外观测重建云层。站点每次随提交部署及每 6 小时的计划部署都会尝试同步公开源的最新一帧，按地理网格重采样，通过亮温估算云层不透明度，并用参考纹理填补极区和缺测格点。观测影像面板显示云图自己的采集时间。云图超过 36 小时、源不可用或进入备考日期回放时，切换到参考云层。[NOAA GMGSI 开放数据](https://registry.opendata.aws/noaa-gmgsi/)
- 地球地表定向使用 IERS 公布的极移、UT1 和天球极偏移，经过 ERFA 的 IAU 2006/2000A 变换及浏览器四元数插值。超出近期数据表的日期采用 IAU 主项。[USNO IERS Bulletin A](https://maia.usno.navy.mil/products/bulletin-a.htm) · [Astropy 的 IERS 数据说明](https://docs.astropy.org/en/stable/utils/iers.html)
- 「观测比例」保留方向、偏心率和相对相位，并拉开各行星和卫星的视觉尺度。「等比例」把日心距离与行星直径用同一倍率绘制，并叠加用于定位的光点。点「播放公转」可按 1 秒模拟 7 天浏览约一个地球年，随时暂停或回到基准日。公转播放和备考时间轴各自有独立控制。
- 天然卫星投向行星的食影按照原始星历距离、卫星实际半径和太阳视圆面重叠面积计算。卫星与航天器进入母行星影区时也会按太阳可见比例变暗。遮挡计算使用等效球体，暗面保留微弱的间接光近似。[JPL 行星物理参数](https://ssd.jpl.nasa.gov/planets/phys_par.html) · [土星环资料](https://science.nasa.gov/saturn/facts/)
- 首屏大气在视线和太阳方向上积分分子及气溶胶衰减，分子、气溶胶的密度标高分别为 8 公里和 1.2 公里。浏览器使用三波段单次散射，低档采用少量采样。[Eric Bruneton 的大气散射资料](https://ebruneton.github.io/precomputed_atmospheric_scattering/)

素材和授权见 [素材与许可证](素材与许可证.md)。完整检查数据见 [验收记录](验收记录.md)。
