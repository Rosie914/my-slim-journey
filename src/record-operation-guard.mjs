// Shared confirmation and refresh feedback for record operations.
// A successful HTTP response alone is not proof that RLS permitted a mutation.
export function confirmedRecordId(data,error,expectedId=null){
 if(error)throw error;
 const id=data?.id;
 if(id==null||String(id).trim()===''||(expectedId!=null&&String(id)!==String(expectedId)))
  throw Error('伺服器尚未確認操作，請重新整理紀錄再操作。');
 return id;
}
// null means the month loader already reports its own failure.
export function activityRefreshFeedback(monthOk,syncOk){
 if(monthOk!==true)return null;
 if(syncOk!==true)return '運動紀錄已更新，但 Apple 健康同步狀態暫時無法讀取。';
 return '已重新讀取最新上傳資料。若數值未變，請先執行 Apple 健康捷徑再更新。';
}
