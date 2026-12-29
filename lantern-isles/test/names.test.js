import test from 'node:test'
import assert from 'node:assert/strict'
import {goods,roomLog,roomError} from '../public/table.js'
import {cards} from '../public/voyage.js'
import {cost} from '../public/strategy.js'

test('资源和发展卡只改显示名称，保留原有顺序、标识和造价',()=>{
  assert.deepEqual(goods,['木材','小麦','砖块','羊毛','矿石'])
  assert.equal(cost('village'),'木1 麦1 羊1')
  assert.deepEqual(Object.fromEntries(Object.entries(cards).map(([id,[name]])=>[id,name])),{
    escort:'骑士卡',yard:'道路建设卡',fair:'丰收卡',beacon:'胜利分数卡'
  })
})
test('既有房间的记录和提示使用新术语，昵称保持原样',()=>{
  for(const [before,after] of [
    ['海盗 买了一张航海牌','海盗 买了一张发展卡'],
    ['护航艇 使用了护航艇','护航艇 使用了骑士卡'],
    ['麦穗 用 2 陶土 换了 陶土 的 1 麦穗','麦穗 用 2 砖块 换了 陶土 的 1 小麦'],
    ['青柠 掷出了 7，海盗来袭','青柠 掷出了 7，强盗来袭'],
    ['小帆 卸下了 3 份超载物资','小帆 弃掉了 3 张资源卡'],
    ['小帆 封锁了 3 点麦穗，从 海盗 取得 1 份物资','小帆 封锁了 3 点小麦，从 海盗 取得 1 张资源卡'],
    ['甲 与 乙 交换了 陶土 ×1 和 麦穗 ×1','甲 与 乙 交换了 砖块 ×1 和 小麦 ×1']
  ]){
    assert.equal(roomLog(before),after)
    assert.equal(roomLog(after),after)
  }
  assert.equal(roomError('物资不足'),'资源不足')
})
