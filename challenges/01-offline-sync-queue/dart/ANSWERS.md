 1:
  - When two updates merge, i keep the latest id and createAt, because in the real life, this operation contains the last updates.
  - The code sends just what matters, the server doesnt want to know if a operation was deleted on mobile device or if an operation had thousands of updates.
  - The dead letter block next ops to protect integrity of an operation, for example: if a CREATE opreation fail and goes to dead letter block, if an update or delete of this operation tries to go to server, it will broke the service.

 2: 
  -  The complexity of enqueue is O(n), because we used alot of O(1) across the code.
  -  We used Map of Lists (Hash Table), because with hash tables we can use the key/value system to acess elements directly with the key, instead of iterate all elements O(n) as how happens on flat lists.

 3:
  - I like the key/value system, so in the most of cases i will chose Isar, because is more performatic, i know that isar db is not receiving any maintenance, but we have isar community, and another options like Hive.
  - If the app dies while send is waiting from the server, we can build a function that checks on the server if the operation was completed, and use an different id to make the relationship between the registrys.
  