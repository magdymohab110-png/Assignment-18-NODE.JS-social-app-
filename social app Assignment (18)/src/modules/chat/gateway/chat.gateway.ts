import { Server, Socket } from "socket.io";
import chatEvents from "./chat.events.js";

class ChatGateway{
    
    constructor(){}

    registerEvents = async(socket : Socket,io : Server)=>{

        chatEvents.hi(socket);
        chatEvents.sayHi(socket);
    }

}

export default new ChatGateway();