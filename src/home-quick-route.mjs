// Home quick navigation is a route, never a data write.
const MEALS=new Set(['breakfast','lunch','dinner','snack','other']);
export function homeQuickMealType(value){return typeof value==='string'&&MEALS.has(value)?value:'';}
export function canOpenHomeMeal({owner,currentOwner,tab,date,diaryDate}={}){
 return typeof owner==='string'&&owner.length>0&&owner===currentOwner&&tab==='meals'&&typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&date===diaryDate;
}
export function canOpenHomeActivity({owner,currentOwner,tab}={}){
 return typeof owner==='string'&&owner.length>0&&owner===currentOwner&&tab==='activity';
}
