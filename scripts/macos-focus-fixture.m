// Test-only foreground application for smoke-macos-focus.cjs. Electron's
// sendInputEvent bypasses the WindowServer decision we need to exercise.
#import <Cocoa/Cocoa.h>
#import <CoreGraphics/CoreGraphics.h>
#include <unistd.h>

@interface FocusWindow : NSWindow
@property NSInteger keys;
@property NSInteger losses;
@end

@implementation FocusWindow
- (void)keyDown:(NSEvent *)event {
    if (event.keyCode == 7) self.keys++;
}
- (void)resignKeyWindow {
    self.losses++;
    [super resignKeyWindow];
}
@end

static void post(CGEventRef event) {
    CGEventSetFlags(event, 0);
    CGEventPost(kCGHIDEventTap, event);
    CFRelease(event);
}

static void runCommand(NSString *line, FocusWindow *window, NSInteger overlay) {
    char action[16];
    int x = 0, y = 0;
    if (sscanf(line.UTF8String, "%15s %d %d", action, &x, &y) < 1) exit(1);
    NSString *command = @(action);
    pid_t front = NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
    BOOL fixture = front == getpid() && window.isKeyWindow && NSApp.active;
    BOOL cue = front == getppid();
    if ([command isEqual:@"status"]) {
        printf("%d %ld %ld\n", fixture, (long)window.losses, (long)window.keys);
        return;
    }
    // Stop if the user switches to any other app. Never type into it.
    if (!fixture && !cue) exit(2);
    if ([command isEqual:@"fixtureKey"] || [command isEqual:@"cueKey"] || [command isEqual:@"cueEscape"]) {
        if (fixture != [command isEqual:@"fixtureKey"]) exit(3);
        CGKeyCode key = [command isEqual:@"cueEscape"] ? 53 : 7;
        post(CGEventCreateKeyboardEvent(NULL, key, true));
        post(CGEventCreateKeyboardEvent(NULL, key, false));
    } else if ([command isEqual:@"activate"]) {
        [NSApp activateIgnoringOtherApps:YES];
        [window makeKeyAndOrderFront:nil];
    } else {
        NSPoint point = NSMakePoint(x, NSScreen.screens.firstObject.frame.size.height - y);
        if ([command isEqual:@"down"] || [command isEqual:@"right"] || [command isEqual:@"scroll"]) {
            if ([NSWindow windowNumberAtPoint:point belowWindowWithWindowNumber:0] != overlay) {
                puts("covered");
                return;
            }
        }
        if ([command isEqual:@"right"]) {
            post(CGEventCreateMouseEvent(NULL, kCGEventRightMouseDown, CGPointMake(x, y), kCGMouseButtonRight));
            post(CGEventCreateMouseEvent(NULL, kCGEventRightMouseUp, CGPointMake(x, y), kCGMouseButtonRight));
        } else if ([command isEqual:@"scroll"]) {
            CGEventRef event = CGEventCreateScrollWheelEvent(NULL, kCGScrollEventUnitPixel, 1, -120);
            CGEventSetLocation(event, CGPointMake(x, y));
            post(event);
        } else {
            NSDictionary *types = @{@"move": @(kCGEventMouseMoved), @"down": @(kCGEventLeftMouseDown),
                                    @"drag": @(kCGEventLeftMouseDragged), @"up": @(kCGEventLeftMouseUp)};
            if (!types[command]) exit(5);
            CGEventRef mouse = CGEventCreateMouseEvent(NULL, [types[command] unsignedIntValue],
                                                       CGPointMake(x, y), kCGMouseButtonLeft);
            CGEventSetIntegerValueField(mouse, kCGMouseEventClickState, 1);
            post(mouse);
        }
    }
    puts("ok");
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc != 2 || !CGPreflightPostEventAccess()) {
            fprintf(stderr, "Requires an interactive Mac already authorized to post test events.\n");
            return 1;
        }
        NSInteger overlay = atoi(argv[1]);
        if (overlay <= 0) return 1;
        setbuf(stdout, NULL);
        NSApplication *app = NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        FocusWindow *window = [[FocusWindow alloc] initWithContentRect:NSMakeRect(0, 0, 360, 200)
            styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
        window.title = @"Cue keyboard destination test";
        window.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
        [window center];
        [window makeKeyAndOrderFront:nil];
        [app activateIgnoringOtherApps:YES];
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
            char buffer[80];
            while (fgets(buffer, sizeof(buffer), stdin)) {
                NSString *line = @(buffer);
                dispatch_sync(dispatch_get_main_queue(), ^{
                    runCommand(line, window, overlay);
                });
            }
            exit(0);
        });
        [app run];
    }
}
