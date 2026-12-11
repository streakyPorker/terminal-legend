/**
 * The `/v3 help` text.
 *
 * It lives outside `view/panels/` on purpose: the command surface needs it,
 * and importing a `.tsx` module from there drags the whole React panel layer
 * (and its JSX) into hosts that only want the command layer.
 */

export function helpText(): string {
  return [
    '终末传奇 · 命令',
    '/v3 new [国家]        开一局新游戏（默认大清）',
    '/v3 status            查看当前状态',
    '/v3 next              批准并推进一月',
    '/v3 run [月数]        后台托管 N 月，遇事件/战争/越权即中断',
    '/v3 stop              停止托管（本月推进结束后停下）',
    '/v3 council           打开御前议事',
    '/v3 rankings          查看列强经济/人口/军事/科技/外交排名',
    '/v3 secretary         让秘书拟旨（报告稍后呈上）',
    '/v3 delegate internal|diplomacy on|off  切换委托',
    '/v3 panel             打开完整面板',
    '　建造面板（只读）：下单请在对话中下令（v3_action build/upgrade），行内可取消/↑/↓/置顶',
    '/v3 events            查看待决事件',
    '/v3 resolve <事件> <选项>  处理事件',
    '/v3 play <国家>       切换扮演国家',
    '/v3 cheat <天命> ...  天命：treasury/techPoints/building/relations/warScore/date/event/leader',
    '/v3 ironman on|off    铁人模式（仅开局第一个月，禁天命与多存档）',
    '/v3 save [名字]       保存',
    '/v3 load [名字]       读取',
    '/v3 end               结束本局',
    '/v3 help              本帮助',
    '',
    '也可以直接用自然语言：告诉 Claude 你要建工厂、加税、结盟或宣战。',
  ].join('\n')
}
