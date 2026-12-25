import { Socket } from "socket.io"
import chatService from "../chat.service.js";

class ChatEvents{
    
    constructor(){}

        // ======================================= hi ========================================================

    hi=(socket : Socket)=>{
            try {
                socket.on("hiFront" , async(data)=>{
                    console.log(await chatService.hi(data));
                    
                })

            } catch (error) {
                socket.emit("custom_error", {message : "error from hi event"})
            }
    }

        // ======================================= sayHi ========================================================

    sayHi=(socket : Socket)=>{
           try {
            socket.on("sayHi" , async(data , cb)=>{
                const response = await chatService.sayHi(data);
                cb?.(response); // to not give error if front dont send callback

            })
            
           } catch (error) {
                socket.emit("custom_error", {message : "error from sayHi event"})
            
           }
    }
}

export default new ChatEvents();