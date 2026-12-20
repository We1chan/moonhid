///|
fn user_args() -> Array[String] {
  let args = @env.args()
  if args.length() < 2 {
    []
  } else {
    args[2:].to_owned()
  }
}

///|
extern "js" fn write_stderr_bytes(message : Bytes) -> Unit =
  #| message => { process.stderr.write(message); }

///|
// process.exit() drops pending JSONL writes when stdout is a slow pipe.
// All callers return directly after setting the CLI status.
extern "js" fn set_exit_status(status : Int32) -> Unit =
  #| status => { process.exitCode = status; }
