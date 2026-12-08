import { FaGithub } from "react-icons/fa";
function Footer() {
  return (
    <footer className="border-t border-edge px-6 py-5">
      <div className="max-w-5xl mx-auto flex items-center justify-between">
        
        <p className="text-ink-2 text-xs">
          © 2026 SyncSpace · Made by Dev Rajput
        </p>
         <div className="flex gap-3">
                  <a
            href="https://github.com/iamDevRajput/SyncSpace"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-ink-2 text-xs hover:text-ink transition"
          >
            <FaGithub className="w-5 h-5" />
            
          </a>
         </div>
      </div>
    </footer>
  );
}

export default Footer
