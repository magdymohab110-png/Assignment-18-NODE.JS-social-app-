import { NextFunction, Request , Response } from "express";
import { AppError } from "../utils/globalErrorHandling.js";
import jwt, { JwtPayload }  from 'jsonwebtoken';
import { ACCESS_TOKEN_SIGNTURE } from "../../config/config.service.js";
import  UserRepository  from "../../DB/repositories/user.repository.js";
import { CompareSync } from "../security/hash.js";
import redisService from "../service/redis.service.js";

// ========================================== decoded_and_fetch_use ==========================================================
export const decoded_and_fetch_user = async(authorization : string)=>{
    
    const [prefix , token] = authorization?.split(" ") as string[];

    if(!token){
        throw new AppError(" token is required" , 400);
    }

   switch(prefix){
    case "Basic" : 

    const data = Buffer.from(token , "base64").toString();
    const [email , password] = data?.split(":");
    // console.log({email , password});
    
    const emailLowerCase = email?.toLocaleLowerCase()
  

    const userExist = await UserRepository.findOne({filter : {email : emailLowerCase as string}});
    if(!userExist){
      throw new AppError("email not exist" , 404);
    }
 if (!userExist.password || userExist.provider === "google") {
    throw new AppError("this account uses Google sign-in", 400);
}

    if(!await CompareSync({plainText : password as string , Encrypted : userExist.password})){
      throw new AppError("password invalid not exist" , 401);
    }

    return{data : userExist , decoded : undefined}
    
    case "Bearer" :
   const verifyToken = jwt.verify(token as string , ACCESS_TOKEN_SIGNTURE) as JwtPayload;
    // console.log({token});

    if(!verifyToken) throw new AppError("token invalid" , 400);

        const userById = await UserRepository.findByIdUser({
        id: verifyToken.id,
    });

        if (!userById) {
        throw new AppError("user not found", 404);
    }
if(userById.changeCredentialAt && userById.changeCredentialAt?.getTime() > +verifyToken.iat! * 1000){
    throw new AppError("the token is expired please log in" ,  400);
}

if(!userById?.isConfirmed){
    throw new AppError("user not confirmed yet" ,  400);
}

// log out from specific device

if (verifyToken.id && userById._id) {
const revokedToken = await redisService.ttl(
    redisService.RevokeTokenKey(userById._id,verifyToken.id)
);

if (revokedToken! > 0) {
    throw new AppError("the token is expired y logged out from this device" ,  400);
}
}
    return {data : userById , decoded : verifyToken}

    default:
    throw new AppError("invalid token prefix", 401);
   }
    
    
}

// ========================================== authentication ==========================================================
export const authentication = async(req : Request,res : Response ,next : NextFunction)=>{
    const {authorization} = req.headers;
    
    if(!authorization)throw new AppError("auhthorization not exist" ,400);
    
    const {data , decoded} = await decoded_and_fetch_user(authorization);
    req.user = data;
    req.decoded = decoded;
    
    next();

};

// ========================================== authentication_gql ==========================================================

export const authentication_gql = async(authorization : string)=>{

    if(!authorization)throw new AppError("auhthorization not exist" ,400);

    const result = await decoded_and_fetch_user(authorization);
    return result;
};
