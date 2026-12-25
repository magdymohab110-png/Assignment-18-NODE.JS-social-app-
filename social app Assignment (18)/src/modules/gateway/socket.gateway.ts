import { createCorsOptions } from "../../helper/bootstrap.helper.js";
import { ALLOW_ORIGINS } from "../../config/config.service.js";
import {Server as httpServer} from "node:http"
import {Server, Socket} from "socket.io"
import { decoded_and_fetch_user } from "../../common/middleware/authtication.js";
import RedisService from "../../common/service/redis.service.js";

const corsOptions = createCorsOptions(ALLOW_ORIGINS);

class SocketGateway{

    constructor(){}

    initTo = (httpServer : httpServer)=>{
        const io = new Server(httpServer,{
            cors : corsOptions
        })

        io.use( async(socket , next)=>{
            try {
                
            const authorization = socket.handshake.auth.authorization || socket.handshake.headers.authorization;
            const {data:user , decoded} = await decoded_and_fetch_user(authorization);
            socket.data.user = user;
            
            next();
            } catch (error : any) {
               console.log(error.message);
            }
        })

        io.on("connection" , async(socket : Socket)=>{
            await RedisService.addSocket({userId : socket.data.user._id , socketId : socket.id});
            console.log("before : " ,await RedisService.getSockets(socket.data.user._id));
            
            // still exist code

            
        socket.on("disconnect" , async()=>{
            await RedisService.removeSocket({userId : socket.data.user._id , socketId : socket.id});
            console.log("after : ",await RedisService.getSockets(socket.data.user._id));

            
        })

        })

    }
}

export default new SocketGateway();