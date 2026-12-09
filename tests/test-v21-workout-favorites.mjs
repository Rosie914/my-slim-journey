import assert from 'node:assert/strict';
import * as api from '../src/workout-favorites.mjs';
export function testFavorites(assert,api){
 const {workoutFavoriteKey,readWorkoutFavorites,saveWorkoutFavorite,removeWorkoutFavorite,favoriteWorkoutChoices}=api;
 const A='27000000-0000-4000-8000-000000000001',B='27000000-0000-4000-8000-000000000002',data=new Map();
 const store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 assert.deepEqual(readWorkoutFavorites(store,A),[]);
 assert.deepEqual(saveWorkoutFavorite(store,A,{name:'  飛輪 ',minutes:35,calories:300}),[{name:'飛輪',minutes:35}]);
 assert.deepEqual(readWorkoutFavorites(store,B),[]);
 assert.deepEqual(saveWorkoutFavorite(store,A,{name:'飛輪',minutes:45}),[{name:'飛輪',minutes:45}]);
 saveWorkoutFavorite(store,B,{name:'瑜珈',minutes:20});
 const groups=favoriteWorkoutChoices(readWorkoutFavorites(store,A),[{name:'飛輪',minutes:30},{name:'快走',minutes:20}],[{name:'飛輪',minutes:30},{name:'瑜珈',minutes:30}]);
 assert.deepEqual(groups.recent,[{name:'快走',minutes:20}]);assert.deepEqual(groups.presets,[{name:'瑜珈',minutes:30}]);
 for(const v of [{name:'',minutes:30},{name:'Apple 健康每日摘要',minutes:30},{name:'快走',minutes:0},{name:'快走',minutes:1441},{name:'快走',minutes:1.5},{name:'快走',minutes:'30'}])assert.throws(()=>saveWorkoutFavorite(store,A,v));
 assert.throws(()=>workoutFavoriteKey('guest'));
 for(let i=0;i<11;i++)saveWorkoutFavorite(store,A,{name:'運動'+i,minutes:10});
 assert.equal(readWorkoutFavorites(store,A).length,12);assert.throws(()=>saveWorkoutFavorite(store,A,{name:'超過上限',minutes:10}));
 assert.equal(saveWorkoutFavorite(store,A,{name:'飛輪',minutes:60})[0].minutes,60);
 assert.equal(removeWorkoutFavorite(store,A,'飛輪').length,11);assert.equal(readWorkoutFavorites(store,B)[0].name,'瑜珈');
 const key=workoutFavoriteKey(A);data.set(key,'corrupt');assert.throws(()=>saveWorkoutFavorite(store,A,{name:'快走',minutes:30}));assert.equal(data.get(key),'corrupt');
 data.delete(key);saveWorkoutFavorite(store,A,{name:'快走',minutes:20});assert.deepEqual(removeWorkoutFavorite(store,A,'快走'),[]);assert.equal(data.has(key),false);
}
testFavorites(assert,api);
console.log('PASS local workout favorites, isolation, update, limits and corrupt storage');
