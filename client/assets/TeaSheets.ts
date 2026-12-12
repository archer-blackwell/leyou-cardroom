import {Node,tween} from 'cc';

export const paperDrawers=['tier','signin','rules','friend','region','beginner','phrases'];
export function slideSheet(node:Node){
  const rest=node.position.clone();node.setPosition(rest.x,rest.y-42);
  tween(node).to(.23,{position:rest},{easing:'sineOut'}).start();
}
export const cardRules:Record<string,string[]>={'斗地主':['三人叫分，地主取三张底牌。','按同牌型、同张数比点数。','炸弹与王炸可跨牌型，先出完一方胜。'],'跑得快':['持指定三的玩家首出并带上该牌。','可以压过就必须跟牌。','先出完手牌获胜。'],'够级':['六人隔座联邦，对门互管够级牌。','憋三发四，可烧牌、闷牌。','按六席出完的名次结算联邦成绩。'],'保皇':['皇帝用三张同花同点牌册封侍卫。','侍卫选明保或暗保，特画最大。','两人名次和小于 6 胜，等于 6 平。'],'血战到底':['开局定缺，先打完缺门，不可吃。','可碰、杠，一炮多响。','胡牌者离场，其余继续至三家胡或流局。'],'推倒胡':['可吃上家打出的顺子牌，可碰、杠。','四组面子与一对将，支持七对。','本桌无花牌，以固定台费结算。']};
