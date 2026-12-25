import {Express} from "express"
import  cors  from 'cors';

export function createCorsOptions( ALLOW_ORIGINS : string[] ){

  return{

         origin : function(origin : string | undefined , cb : (err:Error | null , allow?:boolean) => void ){
            // console.log("origin:", origin);
            if([...ALLOW_ORIGINS , undefined].includes(origin)){
                cb(null,true)
            }
            else{
                cb(new Error("not allowed origin"))
            }
        }


  }

}


export const applyCors = (app : Express , ALLOW_ORIGINS : string[])=>{
    app.use(cors(createCorsOptions(ALLOW_ORIGINS)));
}

