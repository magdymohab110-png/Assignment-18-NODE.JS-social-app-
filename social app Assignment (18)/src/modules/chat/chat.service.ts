
class ChatServices{

    constructor(){}

      // ============================================== socket.io =================================
    // ============================================== hi =================================
    hi = async(data : any)=>{
        return data        
    }

    // ============================================== sayHi =================================

    sayHi = async(data :any)=>{
        console.log({data});
        return "hello from back"
        
    }
}

export default new ChatServices();